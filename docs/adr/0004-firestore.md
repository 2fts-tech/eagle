# ADR 0004: Store everything in Firestore

Replaces the parts of [ADR 0003](0003-service-owned-transactions.md) about MySQL's
locks and sessions. Services still own transactions.

## Context

EAGLE stored its data in MySQL. It may later move into vgs-stars, which already
runs FastAPI on Firestore in London, or on to Azure Cosmos DB. The beta's data was
not being kept, so there was nothing to migrate (issue #152).

## Decision

### Layout

```text
squadrons/{squadron_id}
users/{service_no}           name, squadron_id, auth_subject
winches/{winch_id}           registration, squadron_id, counters {left, right, hours}
  days/{YYYY-MM-DD}          squadron_id, brought_forward {left, right, hours},
                             inspection   {service_no, timestamp, hours, corrected {left, right}}
                             sign_ons     a list of {service_no, trainee, timestamp}
                             cable_check  {service_no, timestamp}
                             finish_day   {service_no, timestamp, hours}
                             launches     {launch_id: {number, drum, launched_at, operator_sn}}
  remarks/{id}               day, text, launch_id, added_by, added_at
  repairs/{id}               day, text, launch_id, added_by, added_at,
                             worker       {service_no, timestamp}
                             supervisor   {service_no, timestamp}
```

- **One document holds a winch's whole day.** Every screen and the export need all
  of it, and Firestore charges for each document read. A busy day of 70 launches is
  under 15 KB, and the limit is 1 MB.
- **A step's field is missing until the step is taken.** Sign-ons are a list,
  because there can be several. `corrected` holds only the drums whose number was
  wrong.
- **Remarks and repairs are beside the days, not in them.** All of a winch's can then be
  listed without reading every day. `launch_id` is null for one about no launch. A
  repair's `worker` and `supervisor` are missing until they sign.
- **The winch holds the counters.** Launch numbers come from there, not from
  searching for the last launch. The service updates them in the same transaction.
- **`launched_at` gives the order of launches.** Copies of the API can have slightly
  different clocks, so a launch that would not be later than the last one is saved a
  microsecond after it. Undo relies on this to find a drum's latest launch.
- **Each winch action writes only under that winch.**

### Finding who signed in

`auth_subject` is the user's ID from Clerk, and each request searches `users` for
it. Firestore cannot make a field unique. Linking a login therefore searches and
saves in one transaction, so two people cannot be linked to it at the same moment.
If two users ever do have the same login, for example after an edit by hand, that
login is refused with 403.

### Transactions

- **`TransactionRunner` has two methods.** `run` saves, and `read` only reads.
  `read` sees one moment in time and holds up nobody who is saving.
- **Clashes are settled by trying again.** When two transactions clash over a record,
  Firestore lets one through and refuses the other, whose function then runs again.
  It waits a random moment first, or requests that clash would keep clashing.
- **So each action reads the winch and the day before it writes.** This is what
  stops two people taking the same step, a launch landing after a finish, and two
  launches sharing a number.
- **A launch is never saved twice by one request.** If a save goes through but the reply
  is lost, Google's library sends it again, is refused, and runs the function again.
  The launch ID is made before the transaction starts, so the second run finds the
  launch already there. The other steps answer 409, and the app loads the day again.
  The app makes the ID of a remark or a repair and keeps it until that is saved. The API answers
  an ID it already has with the saved one, so sending it again is safe, even after the finish.
  The same signature sent again also changes nothing. Deleting a repair again answers 404,
  which means it is already gone.
  A sign-on has no such check and could be listed twice.
- **A new remark or repair reads the day but does not change it.** A finish or an undo at
  the same moment does change the day, so one of the two runs again. Undoing a launch
  deletes its remarks and sets the `launch_id` of its repairs to null in the same
  transaction, so nothing is left on a launch that is gone.
- **The finish reads the day's repairs in its own transaction.** It is refused while a
  signature is missing, so no finished day can have one missing.
- **A save touches only what changed.** Only the inspection writes a whole day, and
  it fails if the day exists.
- **A transaction gets 8 seconds.** After that, or if the database cannot be
  reached, the API answers 503 with `Retry-After: 5` (SR-008). If the time runs out
  while a save is being sent, it may still go through. The day is never half saved.
- **After an outage the API reconnects at least every 5 seconds.** Left alone,
  Google's library waits up to two minutes, and SR-016 allows 30 seconds. The library
  has no public setting for this, so `backend/database/firestore.py` changes two of its
  private lists. A test fails if an update moves them.

### What MySQL used to check

| MySQL | Now |
|---|---|
| Row lock on the winch | The transaction runs again after a clash |
| Foreign keys | Services check that the squadron, winch and users exist (SR-003) |
| Unique `auth_subject` | The search and the save share one transaction |
| Column types | Records are checked when they are saved and when they are read. One that does not fit gives a 500, and nothing is saved |
| Alembic migrations | None yet. A change to the layout will need a script kept in the repo |

### Keeping it contained

Only the repositories and `backend/database/firestore.py` import Google's library.
Ruff fails if anything else does, apart from tests. Repositories return plain
dataclasses. `backend/firestore.rules` refuses every browser, and the API's library is
not affected by those rules.

## Checked on a real database

The emulator does not behave exactly like the real service, so on 27 December 2026
this was also run on a Firestore database in London, in a Google project made for
testing, from a laptop.

| Check | Result |
|---|---|
| Every clash in `tests/test_clashes.py`, three times | All passed |
| Two launches at once on one drum | Both saved, the slower in 0.7 seconds |
| Five at once | All saved, the slowest in 3.3 seconds |
| Twenty at once, three times | 9, 10 and 12 saved, with no number repeated or skipped. The rest got 503 after 8 seconds |
| Two people finishing the day at once, 100 times | One finish saved each time, and the other person told the day was finished |
| Sample data, a whole day, the export and the development reset | All worked, so no index is missing |
| Reading and writing without signing in to Google | Refused |

It found one problem that the emulator hides. In a clash, Firestore can also refuse a
read, and Google's library only tries again when a save is refused. About one clash in
fifty ended in a 503 for no reason, so the runner now tries again itself.

The test database uses Google's own rules for refusing browsers, which do the same as
`backend/firestore.rules`. That file has only been tested on the emulator.

The clash tests for remarks and repairs are newer, and have only been run on the emulator.

To repeat the clash tests, sign in to Google and run
`CLASH_TEST_PROJECT=<project ID> pytest tests/test_clashes.py` from `backend/`. No other
test runs on a real project, and the production project is refused.

## Consequences

- Opening a winch reads four documents, plus the people it names and the day's remarks
  and repairs. Recording a launch reads five and writes two.
- A transaction cannot read what it has just saved, so the inspection, sign-on, cable
  check and finish each read the day back in a second one.
- Squadron and service numbers must match exactly, including capitals. MySQL ignored
  capitals.
- An ID with a slash in it would point at a different document, so repositories treat
  one as unknown.
- Launch IDs are random text, and say nothing about order.
- Finished days are never deleted, apart from by the development reset.

**Moving into vgs-stars:** the repositories, layout and tests can be copied across.
vgs-stars keeps its own list of people in `roster_people`, so someone will have to
decide how that and `users` fit together.

**Moving to Cosmos DB:** only the repositories and the transaction runner should need
rewriting. Cosmos DB can save several records together only if they share a partition
key, and the winch ID can be that key. A Cosmos DB batch cannot decide what to
write from what it reads, so each save would instead check that the winch and day have
not changed since they were read.
