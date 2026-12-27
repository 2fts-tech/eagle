# Orchestrated write: sequence diagram

`POST /winches/{winch_id}/launches` is the write that relies most on its transaction. It has to
number launches in order when several arrive at once, and refuse one that
arrives while the day is being finished. The rules it follows are in
[ADR 0003](../adr/0003-service-owned-transactions.md) and
[ADR 0004](../adr/0004-firestore.md).

```mermaid
sequenceDiagram
    participant Client
    participant Router as launch router
    participant Service as LaunchService
    participant Runner as TransactionRunner
    participant Repos as Repositories
    participant DB as Firestore

    Client ->> Router: POST /winches/{winch_id}/launches
    Note over Router: Sign-in has already finished, in its own transaction
    Router ->> Service: create_launch(principal, winch_id, payload)
    Service ->> Service: make the launch ID
    Service ->> Runner: run(function)

    loop until the save goes through, for up to 8 seconds
        Runner ->> DB: begin a transaction
        Runner ->> Service: call the function with the repositories

        Service ->> Repos: winches.get, then check the caller
        Repos ->> DB: read the winch and the caller
        DB -->> Service: the winch, with its counters
        Service ->> Service: read the clock
        Service ->> Repos: days.get
        Repos ->> DB: read the day
        DB -->> Service: the day, with its steps and launches
        Service ->> Service: check who is signed on, the driver, the finish and the cable check

        alt a check fails
            Service -->> Runner: raise a domain error
            Runner ->> DB: roll back
            Runner -->> Router: the error
            Router -->> Client: 400, 403 or 404, set by the handler in main.py
        else every check passes
            Service ->> Repos: days.add_launch
            opt not a burn
                Service ->> Repos: winches.save_counters
            end
            Service -->> Runner: launch
            Runner ->> DB: commit both changes
            alt another change to the winch or the day got there first
                DB -->> Runner: refused
                Note over Runner: Waits a random moment, then goes round again
            else no clash
                DB -->> Runner: saved
                Runner -->> Router: launch
                Router -->> Client: 201 Created
            end
        end
    end
```

If the 8 seconds run out, or Firestore cannot be reached, the client gets 503 with
`Retry-After: 5`.

## What to notice

- **Nothing is locked by the app.** Two launches can both read number 411 as the last
  one. Only one of them can save 412. The other runs again, reads 412 and takes 413.
- **A finish cannot slip in between.** It changes the winch and the day, and a launch
  reads both. If a finish is saved first, the launch runs again, sees it and is refused.
- **Every read comes before the first write.** Firestore requires that, and it is why
  the counter is kept on the winch instead of being worked out from past launches.
- **The function can run several times,** so it changes nothing outside itself. The
  launch ID is made before the first run. If a save went through but its reply was lost,
  the next run finds that ID in the day and returns the launch instead of adding another.
- **The launch gets a time later than the day's last launch,** even if this copy of
  the API has a slower clock.
- **A burn has no number,** so it leaves the counter alone.
