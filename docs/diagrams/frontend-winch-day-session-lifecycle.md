# Winch-day lifecycle

Source of truth: `backend/domain/day_log/entities.py` (`DayProgress`), which works
out the stage, and `vikingwinch-frontend/src/pages/WinchTab.tsx`, which shows a
screen for it.

The app does not track how far the day has got. Every load and every step of the
day replies with `today`, and `today.stage` says which screen to show.

## Stages

```mermaid
stateDiagram-v2
    [*] --> inspection
    inspection --> sign_on: inspection signed
    sign_on --> launch: this operator signs on
    launch --> sign_on: someone else signs on
    launch --> finished: day finished
    sign_on --> finished: someone else finishes the day
    finished --> [*]
```

| Stage | Screen | What the operator can do |
|---|---|---|
| `inspection` | `DailyInspectionPanel` | Enter the drum totals and hours, and sign the inspection |
| `sign_on` | `SignOnPanel` | Sign on. It names whoever signed on last. |
| `launch` | `LaunchPanel` | Sign the cable check, then launch and undo. Finish the day. Remarks can be typed, but the API refuses them until #156. |
| `finished` | `SkylogValues` | See the winch's totals to enter in Skylog, and download the log |

The stage depends on who asks. Two operators on the same winch can see different
screens, because only the last person to sign on gets `launch`. A new day starts
at midnight UTC, on the server's clock.

## Sequence

```mermaid
sequenceDiagram
    actor Operator
    participant App as App and WinchOpsPage
    participant Tab as WinchTab
    participant Day as DayOpsProvider
    participant Launch as LaunchOpsProvider
    participant API

    App ->> API: GET /home
    API -->> App: operator, winches and their status
    Operator ->> App: choose a winch
    App ->> Tab: open the winch

    Tab ->> Day: mount
    Day ->> API: GET /winches/{id}/today
    alt the load fails
        API -->> Day: error
        Day -->> Tab: message and "Try again"
    else
        API -->> Day: today
        Day -->> Tab: the screen for today.stage
    end

    loop inspection, sign-on, cable check, finish
        Operator ->> Tab: take the step
        Tab ->> Day: signInspection, recordSignOn, recordCableCheck or finishDay
        Day ->> API: POST /winches/{id}/{step}
        alt saved
            API -->> Day: the new today
        else refused
            API -->> Day: why
            Day ->> API: GET /winches/{id}/today
            API -->> Day: the day as it really is
        end
        Day -->> Tab: the screen for today.stage, and why a step was refused
    end

    loop launches
        Operator ->> Tab: launch
        Tab ->> Launch: executeLaunch(drum, burn)
        Launch ->> API: POST /winches/{id}/launches
        API -->> Launch: the launch
        Launch -->> Tab: new counts
    end

    Operator ->> Tab: download the log
    Tab ->> API: GET /winches/{id}/export?day=today.day
    API -->> Tab: everything in the workbook
```

## When something goes wrong

- **The first load fails.** The app shows why and a "Try again" button. It does
  not show the inspection form, because the winch may already be in use.
- **A step, launch or undo is refused.** The app shows the API's message over the
  screen and loads `today` again. This is how it catches up after a lost reply,
  after someone else signs on, or when it has been left open past midnight.
- **The API cannot be reached.** The app says the change may not have been saved,
  and keeps the screen and what was typed.
- **A later load fails.** The app keeps the last `today` it had.
