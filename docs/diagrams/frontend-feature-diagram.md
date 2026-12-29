# Frontend feature diagram

Source of truth: `vikingwinch-frontend/.oxlintrc.json` and
`vikingwinch-frontend/src/app/featureBoundaries.test.ts`.

## Architecture Layers

The Viking Winch frontend enforces a strict unidirectional layer hierarchy:
`app/` → `features/{name}/` → `core/`. Lower layers must never depend on higher
layers, and feature slices must never import from sibling feature slices.

```mermaid
flowchart TD
   subgraph app["app/ (Application Layer)"]
      app_main["app/ & pages/ (WinchOpsPage, WinchTab, SessionIdentityProvider)"]
    end

   subgraph features["features/{name}/ (Vertical Feature Slices)"]
      direction TB
      subgraph feat_row1["Feature Slices"]
         feat_day["features/day-ops/"]
         feat_launch["features/launch-ops/"]
      end
      subgraph feat_row2["Feature Slices"]
         feat_remarks["features/remarks-repairs/"]
         feat_trainee["features/trainee-ops/"]
         feat_winch["features/winch-ops/"]
      end
    end

   subgraph core["core/ (Core Shared Layer)"]
      core_main["core/ (components, http, types)"]
    end

   app -->|" ALLOWED "| features
   features -->|" ALLOWED "| core
%% Explicitly marked forbidden sideways imports between feature slices
   feat_day x-.-x|" FORBIDDEN (Oxlint) "| feat_launch
   feat_launch x-.-x|" FORBIDDEN (Oxlint) "| feat_remarks
   feat_trainee x-.-x|" FORBIDDEN (Oxlint) "| feat_launch
   feat_winch x-.-x|" FORBIDDEN (Oxlint) "| feat_day
```

## Feature Slice Independence and Oxlint Enforcement

Sibling feature slices under `src/features/` are completely isolated. Direct cross-feature
imports are strictly forbidden by architectural rules and static linting.

```mermaid
flowchart LR
   subgraph slices["features/{name}/ (Isolated Feature Slices)"]
      day_ops["features/day-ops/"]
      launch_ops["features/launch-ops/"]
      remarks_repairs["features/remarks-repairs/"]
      trainee_ops["features/trainee-ops/"]
      winch_ops["features/winch-ops/"]
    end

    day_ops x-.-x|" FORBIDDEN "| launch_ops
    launch_ops x-.-x|" FORBIDDEN "| remarks_repairs
    trainee_ops x-.-x|" FORBIDDEN "| launch_ops
    winch_ops x-.-x|" FORBIDDEN "| day_ops
```

### Linter Configuration (`.oxlintrc.json`)

Cross-feature boundary enforcement is automated via Oxlint's
`no-restricted-imports` rule in `vikingwinch-frontend/.oxlintrc.json`:

```json
{
  "overrides": [
    {
      "files": ["src/features/**"],
      "rules": {
        "no-restricted-imports": [
          "error",
          {
            "patterns": [
              {
                "group": [
                  "**/features/day-ops/**",
                  "**/features/day-ops",
                  "**/features/launch-ops/**",
                  "**/features/launch-ops",
                  "**/features/remarks-repairs/**",
                  "**/features/remarks-repairs",
                  "**/features/trainee-ops/**",
                  "**/features/trainee-ops",
                  "**/features/winch-ops/**",
                  "**/features/winch-ops",
                  "../*-ops/**",
                  "../*-ops",
                  "../../*-ops/**",
                  "../../*-ops",
                  "../../../*-ops/**",
                  "../../../*-ops",
                  "../remarks-repairs/**",
                  "../remarks-repairs",
                  "../../remarks-repairs/**",
                  "../../remarks-repairs",
                  "../../../remarks-repairs/**",
                  "../../../remarks-repairs"
                ],
                "message": "Cross-feature imports are forbidden outside src/app/."
              }
            ]
          }
        ]
      }
    }
  ]
}
```

### Automated Boundary Test (`featureBoundaries.test.ts`)

The boundary contract is verified in CI by
`src/app/featureBoundaries.test.ts`. This integration test creates a temporary
cross-feature import fixture (e.g. `day-ops` attempting to import from
`launch-ops`) and asserts that `npx oxlint` terminates with a non-zero exit
code and emits the error message:

> `"Cross-feature imports are forbidden outside src/app/."`

## Application-Layer Composition

Because features cannot communicate horizontally, all composition, provider
nesting, and cross-feature orchestration occur at the application layer in
`src/pages/WinchTab.tsx`:

```mermaid
flowchart TD
    subgraph orchestrator["WinchTab Orchestrator (src/pages/WinchTab.tsx)"]
        SessionProvider["SessionIdentityProvider (app/providers)"]
        DayProvider["DayOpsProvider (features/day-ops)"]
        TraineeProvider["TraineeOpsProvider (features/trainee-ops)"]
        LaunchProvider["LaunchOpsProvider (features/launch-ops)"]
        Content["StageScreen"]
    end

    SessionProvider --> DayProvider
    DayProvider -->|"once the day has loaded"| TraineeProvider
    TraineeProvider --> LaunchProvider
    LaunchProvider --> Content

    subgraph views["Screens chosen by StageScreen"]
        di_panel["DailyInspectionPanel (winch-ops)"]
        signon_panel["SignOnPanel (day-ops)"]
        skylog_panel["SkylogValues (day-ops)"]

        subgraph launch_view["Launch screen"]
            launch_panel["LaunchPanel (launch-ops)"]
            remarks_panel["RemarksPanel (remarks-repairs)"]
            repairs_panel["RepairsPanel (remarks-repairs)"]
            finish_panel["FinishDayPanel (day-ops)"]
            trainee_panel["TraineePanel (trainee-ops)"]

            launch_panel --> trainee_panel
            launch_panel --> remarks_panel
            launch_panel --> repairs_panel
            launch_panel --> finish_panel
        end
    end

    Content -->|"stage: 'inspection'"| di_panel
    Content -->|"stage: 'sign_on'"| signon_panel
    Content -->|"stage: 'launch'"| launch_panel
    Content -->|"stage: 'finished'"| skylog_panel
```

A tab with no winch shows `WinchSelectPanel` (winch-ops) instead, from
`src/pages/WinchOpsPage.tsx`. Its winches come from `GET /home`, which `App`
loads.

### Orchestration Mechanics

1. **The day:** `DayOpsProvider` loads `today` from the API and holds it.
   `StageScreen` shows the screen for its `stage` and passes parts of it to the
   panels as props.
2. **Steps:** The inspection, sign-on, cable check and finish each send one
   request. The reply is the new `today`, which replaces the old one, so the next
   screen follows from the reply.
3. **Active driver:** `TraineeOpsProvider` holds who is driving. `WinchTab`
   passes it to `LaunchOpsProvider`, so launches are recorded under the right
   person without `launch-ops` importing `trainee-ops`. Changing the trainee signs
   the operator on again, so `WinchTab` passes `TraineePanel` that step from
   `useDayOps()`, which first checks that nobody else has signed on since. The form is in `core/components/`, because `SignOnPanel` has it too.
4. **Launches:** `LaunchOpsProvider` starts from the launches in `today` and adds
   or removes one after each launch or undo. It sends them through `saveLaunch`
   from `useDayOps()`, which shows a failure and loads the day again after a
   refusal.
5. **Remarks and repairs:** `WinchTab` sends a remark from `RemarksPanel` through `saveRemark`
   from `useDayOps()`, which adds the saved one to `today`, or shows a failure as for a
   launch, so it is seen even when the pop-up is closed or gone. `RepairsPanel` does the
   same through `saveRepair` and `removeRepair`. Both panels use the same form and list.
   The API says in `can_delete` which repairs the operator can delete. An undo takes the
   launch's remarks off the screen at once, and shows its repairs with no launch, as the
   API does with the saved ones. Nobody else can sign a repair in the app until #185 and #186.

## Feature Slices Directory Map

| Slice | Primary Path | State / Reducer | Key Responsibilities |
|---|---|---|---|
| `day-ops` | `src/features/day-ops/` | None, holds `today` from the API | Loading the day, its four steps, its remarks and repairs, `SignOnPanel`, `FinishDayPanel`, `SkylogValues` |
| `launch-ops` | `src/features/launch-ops/` | `launchReducer.ts` | Launch and undo, launch counts, `LaunchPanel`, `DrumControl` |
| `remarks-repairs` | `src/features/remarks-repairs/` | None | Adding remarks and repairs, listing the day's, deleting a repair, `RemarksPanel`, `RepairsPanel` |
| `trainee-ops` | `src/features/trainee-ops/` | None, holds the active driver | Who is driving, `TraineePanel` with the form to change the trainee |
| `winch-ops` | `src/features/winch-ops/` | None | `WinchSelectPanel`, `DailyInspectionPanel`, the export request, the development reset |
