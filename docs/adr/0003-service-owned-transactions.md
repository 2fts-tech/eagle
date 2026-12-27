# ADR 0003: Services own transactions

Supersedes [ADR 0001](0001-transaction-ownership.md).

> **Partly replaced by [ADR 0004](0004-firestore.md).** Services still own
> transactions, only the runner commits, and the function may still run more than
> once. Firestore has no sessions, `flush()` or row locks, so the parts about those,
> MySQL and SQLite describe the code as it was. Remarks and repairs are not saved
> until #156.

## Context

ADR 0001 had routers open and commit the transaction. That left business
rules, permission checks and queries together in the routers. It also blocked
two pieces of planned work: endpoints that combine several domains, and a
move to Firestore, which needs one layer to replace.

It also hid a bug. Signing in read from the request's database session before
the launch endpoint locked the winch. On MySQL's default isolation level
(repeatable read), a session keeps seeing the data as it was at its first
read, even after waiting for a lock. This is what happened on MySQL 8.0 when a
launch arrived while a "finish day" was being saved:

| Setup | The launch waits for the finish | The launch then sees the finish |
|---|---|---|
| Permission check, then lock | Yes | No, so it is recorded after the finish |
| Lock first, on the session sign-in already used | Yes | No |
| Lock first, on a new session | Yes | Yes, so it is refused |

## Decision

- **A service decides what is one transaction.** It passes a function to
  `TransactionRunner.run` (`backend/database/transaction.py`), which gives that
  function the repositories.
- **Only the runner commits.** It commits when the function returns, and saves
  nothing if it raises or is cancelled. Repositories may `flush()` to get a
  generated ID, but never commit. Routers never see a session.
- **Every run opens a new session,** so nothing read earlier in the request can
  hide a newer change.
- **Every change to a winch's day locks the winch first,** before any other
  read. That covers the inspection, sign-on, cable check, finish, launch, undo,
  remark and repair, so two people cannot take the same step at once. The clock
  is read straight after the lock, so launch times stay in the same order as
  launch numbers. The development reset is the one exception.
- **The function may run more than once.** MySQL runs it once, but Firestore
  runs it again when two requests collide. So it reads first and writes last,
  calls nothing outside the database, and changes nothing outside itself. For
  example, Clerk is called before the transaction starts.

## Consequences

- All the reads behind one response come from the same transaction, so a day's
  logs and launches always match each other.
- One request can use several sessions one after the other: one to sign in and
  one for the work. An inspection, sign-on, cable check or finish uses a third,
  because it saves last and then reads the day back for its reply.
- Service tests use mock repositories and need no database.
- SQLite ignores row locks, so the default tests cannot show that a launch
  waits. After changing the lock or the order of reads, repeat the finish and
  launch check above on MySQL.
- To check a change, search for commits. This should find nothing:
  `grep -rn "commit(" backend --include='*.py' | grep -v test`. The runner uses
  `session_factory.begin()`, which commits on its own.
