# Orchestrated write: sequence diagram

`POST /launches` is the write that relies most on its transaction. It has to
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

    Client ->> Router: POST /launches
    Note over Router: Sign-in has already finished, in its own transaction
    Router ->> Service: create_launch(principal, payload)
    Service ->> Runner: run(function)
    Runner ->> DB: BEGIN, on a new session
    Runner ->> Service: call the function with the repositories

    Service ->> Repos: winches.lock
    Repos ->> DB: SELECT winch FOR UPDATE
    Note over DB: Waits for any launch, correction or day log being saved for this winch
    DB -->> Service: winch
    Service ->> Service: read the clock

    Service ->> Repos: check the caller, the latest sign-on, day finished, cable check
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
            Repos ->> DB: SELECT newest numbered launch FOR UPDATE
            DB -->> Service: last number
        end
        Service ->> Repos: launches.add
        Repos ->> DB: INSERT
        DB -->> Service: new ID
        Service -->> Runner: launch
        Runner ->> DB: COMMIT, which releases the locks
        Runner -->> Router: launch
        Router -->> Client: 201 Created
    end
```

## What to notice

- **The lock comes first.** Launches for one winch are recorded one at a time, so
  two can never take the same number and no retry is needed.
- **A finish cannot slip in between.** Saving a day log also needs the winch row,
  because of its foreign key, so a launch and a finish wait for each other.
- **The new session matters.** On a session that had already read something, the
  launch would wait for the finish and still not see it.
- **The newest launch is locked too.** An undo does not lock the winch, so this is
  what makes a launch wait for an undo of the launch before it.
- **A burn has no number,** so it skips that lookup.
