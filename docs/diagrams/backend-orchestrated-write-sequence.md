# Orchestrated write: sequence diagram

`POST /winches/{winch_id}/launches` is the write that relies most on its transaction. It has to
number launches in order when several arrive at once, and refuse one that
arrives while the day is being finished. The rules it follows are in
[ADR 0003](../adr/0003-service-owned-transactions.md).

```mermaid
sequenceDiagram
    participant Client
    participant Router as launch router
    participant Service as LaunchService
    participant Runner as TransactionRunner
    participant Repos as Repositories
    participant DB as MySQL

    Client ->> Router: POST /winches/{winch_id}/launches
    Note over Router: Sign-in has already finished, in its own transaction
    Router ->> Service: create_launch(principal, winch_id, payload)
    Service ->> Runner: run(function)
    Runner ->> DB: BEGIN, on a new session
    Runner ->> Service: call the function with the repositories

    Service ->> Repos: winches.lock
    Repos ->> DB: SELECT winch FOR UPDATE
    Note over DB: Waits for any other change to this winch's day
    DB -->> Service: winch
    Service ->> Service: read the clock

    Service ->> Repos: read today's logs, then check who is signed on, the driver, the finish and the cable check
    Repos ->> DB: SELECT
    DB -->> Service: results

    alt a check fails
        Service -->> Runner: raise a domain error
        Runner ->> DB: ROLLBACK
        Runner -->> Router: the error
        Router -->> Client: 400, 403 or 404, set by the handler in main.py
    else every check passes
        opt not a burn
            Service ->> Repos: launches.last_number
            Repos ->> DB: SELECT newest numbered launch
            DB -->> Service: last number
        end
        Service ->> Repos: launches.add
        Repos ->> DB: INSERT
        DB -->> Service: new ID
        Service -->> Runner: launch
        Runner ->> DB: COMMIT, which releases the lock
        Runner -->> Router: launch
        Router -->> Client: 201 Created
    end
```

## What to notice

- **The lock comes first.** Launches for one winch are recorded one at a time, so
  two can never take the same number and no retry is needed.
- **A finish cannot slip in between.** Every change to a winch's day takes the
  same lock, so a launch waits for a finish, an undo or another launch, and they
  wait for it. No other lock is needed.
- **The new session matters.** On a session that had already read something, the
  launch would wait for the finish and still not see it.
- **A burn has no number,** so it skips that lookup.
