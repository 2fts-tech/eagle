# Frontend state flow

The API decides the day and the app shows it. This page explains where each piece
of state lives and how it changes. The reasons are in
[ADR 0002](adr/0002-composed-reducer-per-aggregate.md), and the
[winch-day lifecycle](diagrams/frontend-winch-day-session-lifecycle.md) shows the
requests in order.

## Where state lives

| State | Where | Filled by |
|---|---|---|
| The operator and the winch list | `App` | `GET /home`, when the app opens and when a tab is added |
| Which winch each tab has open | `WinchOpsPage` | The operator |
| The day of one winch | `DayOpsProvider` | `GET /winches/{id}/today`, and the reply to each step |
| The launches on each drum | `LaunchOpsProvider`, with `launchReducer` | The launches in `today`, then each launch and undo |
| Who is driving | `TraineeOpsProvider` | The operator |
| What is being typed | The panel | The operator |

Each winch tab has its own providers, so two open winches share nothing.

```mermaid
flowchart LR
    api["API"] -->|"today"| day["DayOpsProvider"]
    day -->|"stage"| screen["StageScreen"]
    day -->|"who is signed on"| trainee["TraineeOpsProvider"]
    day -->|"launches"| launches["LaunchOpsProvider"]
    trainee -->|"active driver"| launches
    launches -->|"counts"| screen
    screen -->|"inspection, sign-on, cable check, finish"| day
    screen -->|"launch, undo"| launches
    launches -->|"saveLaunch"| day
    day -->|"request"| api
```

## Steps of the day

The inspection, sign-on, cable check and finish all go through `takeStep` in
`DayOpsProvider`:

1. A second tap is ignored while one is being sent.
2. The reply is the whole of `today`. It replaces the old one, and the next
   screen follows from its `stage`.
3. If the API refuses the step, the app shows the API's message and loads `today`
   again, because its screen may be out of date.
4. If the API cannot be reached, the app says so and keeps the screen and what was
   typed.

## Launches and undos

`LaunchOpsProvider` sends one request at a time for each drum, through
`saveLaunch` from `DayOpsProvider`. Failures are handled in the same way as for a
step. When the reply arrives, `launchReducer` changes the list:

| Action | When | Change |
|---|---|---|
| `RECORD_LAUNCH` | A launch was saved | Adds it to its drum, unless a reload has already listed it |
| `UNDO_LAUNCH` | An undo was saved | Removes that launch by its ID |
| `REPLACE_LAUNCHES` | A new `today` arrived | Uses the launches in it |

A launch and a load can overlap, and the load's reply may then miss the launch.
`DayOpsProvider` counts saved launches and undos. If one was saved while a load
was being sent, it loads again. If one was saved while a step was being sent, it
keeps its own list of launches, as long as the day and the stage are the same.
Remarks and repairs are counted and kept in the same way.

Counts, last launch times and the last drum used are worked out from the lists
with `useMemo`. They are never stored.

## Rules for reducers

- **A reducer is a pure function.** It makes no requests and does not change the
  `state` it is given.
- **When nothing changes, return the same `state` object.** React compares the
  old and new state with `Object.is`. A copy such as `{...state}` counts as a
  change, and every component using that context renders again.

```typescript
case 'RECORD_LAUNCH': {
    const {drum, launch} = action.payload;
    // A reload can list a launch before the reply to the launch itself arrives.
    if (state[drum].some(listed => listed.id === launch.id)) return state;
    return {...state, [drum]: [...state[drum], launch]};
}
```
