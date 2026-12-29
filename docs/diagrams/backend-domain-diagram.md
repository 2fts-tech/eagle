# Backend domain diagram

Source of truth: `backend/.importlinter` and the Ruff rules in
`backend/pyproject.toml`, which CI checks on every pull request. This page is written by hand from those rules, so update it when they
change.

## Layers

Every request goes router → service → repository.

```mermaid
flowchart TD
    router["router.py"] -->|"calls one method"| service["service.py"]
    service -->|"checks permissions with"| authz["AuthorizationService"]
    service -->|"passes a function to"| runner["TransactionRunner"]
    runner -->|"gives it the repositories"| repository["repository.py"]
    repository -->|"reads and writes"| firestore[("Firestore")]
```

| Layer | Does | May not import |
|---|---|---|
| Router | Parses the request, gets the signed-in user, calls its own service | Another domain's service, any repository, `database/`, Google's library |
| Service | Applies business rules and permission checks, combines repositories, decides what is one transaction | Any router, FastAPI, Google's library |
| Repository | Reads and writes one domain's records, returns plain objects from `entities.py` | Another domain's repository, any router, service or schema, FastAPI |

`backend/dependencies.py` builds the services for FastAPI. The transaction rules
are in [ADR 0003](../adr/0003-service-owned-transactions.md) and
[ADR 0004](../adr/0004-firestore.md), which also has the database layout.
[The launch sequence](backend-orchestrated-write-sequence.md) shows them in use.

The import linter cannot check `auth.py`, `main.py` and `dependencies.py`, because
they are single files rather than packages. Ruff checks every file, and allows
Google's library only in the repositories, `database/firestore.py` and tests.

## Which services use which repositories

A service may use any domain's repository. All of them except `UserService`,
which signs people in and looks up initials, also check permissions through
`AuthorizationService`. `DayLogService` uses `WinchService` too, to reply with
the day after each step.

```mermaid
flowchart LR
    subgraph services["Services"]
        authz["AuthorizationService"]
        user_s["UserService"]
        home_s["HomeService"]
        winch_s["WinchService"]
        day_log_s["DayLogService"]
        launch_s["LaunchService"]
        remark_s["RemarkService"]
        repair_s["RepairService"]
        reset_s["ResetService"]
    end
    subgraph repositories["Repositories"]
        winch_r["winches"]
        user_r["users"]
        squadron_r["squadrons"]
        day_r["days"]
        remark_r["remarks"]
        repair_r["repairs"]
    end

    authz --> winch_r & user_r
    user_s --> user_r & squadron_r
    home_s --> winch_r & day_r
    winch_s --> user_r & day_r & remark_r & repair_r
    day_log_s --> winch_r & user_r & day_r & repair_r
    day_log_s --> winch_s
    launch_s --> winch_r & day_r & remark_r & repair_r
    remark_s --> day_r & remark_r
    repair_s --> user_r & day_r & repair_r
    reset_s --> winch_r & day_r & remark_r & repair_r
```

A day's launches are part of its record, so launches have no repository of their own.

## Endpoints

The last column leaves out what the permission check reads. The inspection,
sign-on, cable check and finish all reply with the same response as `today`, and
the reads for that reply are left out too.

| Endpoint | Service method | Repositories |
|---|---|---|
| `GET /home` | `HomeService.get` | `winches`, `days` |
| `GET /people/{service_no}` | `UserService.initials` | `users` |
| `GET /winches/{winch_id}/today` | `WinchService.today` | `days`, `users`, `remarks`, `repairs` |
| `GET /winches/{winch_id}/export` | `WinchService.export` | `days`, `users`, `remarks` |
| `POST /winches/{winch_id}/inspection` | `DayLogService.sign_inspection` | `days`, `winches` |
| `POST /winches/{winch_id}/sign-on` | `DayLogService.sign_on` | `days`, `users` |
| `POST /winches/{winch_id}/cable-check` | `DayLogService.sign_cable_check` | `days` |
| `POST /winches/{winch_id}/finish` | `DayLogService.finish` | `days`, `winches`, `repairs` |
| `POST /winches/{winch_id}/launches` | `LaunchService.create_launch` | `days`, `winches` |
| `DELETE /winches/{winch_id}/launches/{launch_id}` | `LaunchService.undo` | `days`, `winches`, `remarks`, `repairs` |
| `POST /winches/{winch_id}/remarks` | `RemarkService.add` | `days`, `remarks` |
| `POST /winches/{winch_id}/repairs` | `RepairService.add` | `days`, `repairs`, `users` |
| `GET /winches/{winch_id}/repairs/{repair_id}` | `RepairService.get` | `days`, `repairs`, `users` |
| `POST /winches/{winch_id}/repairs/{repair_id}/signatures` | `RepairService.sign` | `repairs`, `users` |
| `DELETE /winches/{winch_id}/repairs/{repair_id}` | `RepairService.delete` | `repairs` |
| `POST /dev/reset-testvgs` | `ResetService.reset` | `days`, `winches`, `remarks`, `repairs` |

`GET /health` has no service. `main.py` answers it without using the database.

## The stage of the day

`DayProgress` in `backend/domain/day_log/entities.py` works out how far a winch
has got from the steps saved in its day. The status in the winch picker, the `stage` in `today`
and the rules for each step all come from it, so the screen shown and the rule
enforced cannot disagree.

| Stage | When |
|---|---|
| `inspection` | Today's inspection has not been signed |
| `sign_on` | Inspected, but the caller is not the last person to sign on |
| `launch` | The caller is the last person to sign on |
| `finished` | The day has been finished, for everyone |

A request with wrong values gets 400 or 422. A request that no longer fits the
day, such as a second inspection, gets 409, which means the app is out of date. A finish
while a repair needs a signature gets 409 too. A
launch without a cable check or after the finish gets 400 (FR-020, FR-021).

## Packages

A lower package never imports a higher one.

```mermaid
flowchart TD
    domain["domain/"] --> database["database/"]
    database --> core["core/"]
```
