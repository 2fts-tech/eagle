# ADR 0002: Composed Reducer per Aggregate Root

## Context

The frontend is split into feature slices under `src/features/` (`day-ops`,
`launch-ops`, `remarks-repairs`, `trainee-ops`, `winch-ops`). Oxlint's
`no-restricted-imports` rule stops one slice importing another.

Some state matters to several slices. A launch is recorded under whoever is
driving, which `trainee-ops` knows. A finished day stops launches, and `day-ops`
knows when a day is finished.

The choice was between:

- **Option A (one reducer per UI feature slice):** each slice keeps its own copy
  of what it needs, and the copies are kept the same with events.
- **Option B (one reducer per aggregate root):** each piece of state has one
  owner, and the page (`src/pages/WinchTab.tsx`) passes it to the slices that
  need it.

This record first described three reducers: launches, crew and day. Issue #151
moved the day's rules to the API, so only the launch reducer is left. The
decision itself has not changed.

## Decision

We use **Option B**. Each piece of state has one owner:

| State | Owner | How it changes |
|---|---|---|
| The day: stage, readings, cable check, who is signed on | The API. `DayOpsProvider` holds its last `today` response. | Every load and every step of the day replaces the whole response |
| The launches on each drum | `launchReducer` in `src/features/launch-ops/state/launchReducer.ts` | `RECORD_LAUNCH`, `UNDO_LAUNCH`, and `REPLACE_LAUNCHES` when a new `today` arrives |
| Who is driving | `TraineeOpsProvider` | The operator picks a driver, or a different sign-on puts the operator back in charge |

- **The API decides the screen.** `WinchTab` shows the screen for the `stage` in
  `today`. The app does not work out the stage itself, so it cannot disagree with
  the API's rules.
- **The page connects the slices.** `WinchTab` nests the providers:
  `SessionIdentityProvider` → `DayOpsProvider` → `TraineeOpsProvider` →
  `LaunchOpsProvider`. `LaunchOpsProvider` gets the launches, the active driver
  and the function that saves a launch as props.
- **Launches have a reducer because their replies are smaller.** A launch replies
  with only that launch and an undo with nothing, so the app updates its own list
  instead of loading the whole day again.
- **Reducers are pure.** They return the same `state` object when nothing
  changes, so nothing re-renders.

## Consequences

- Each launch, reading and sign-on is kept in one place, and no slice imports
  another.
- When an action is refused, the app loads `today` again and ends up on the right
  screen.
- `launchReducer` is tested without React or a network, in
  `launchReducer.test.ts`.
- Sharing something between slices means passing props through `WinchTab.tsx`.
