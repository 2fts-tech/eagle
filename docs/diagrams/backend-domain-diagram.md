# Backend domain diagram

Source of truth: `backend/.importlinter`, which CI checks on every pull
request. This page is written by hand from those rules, so update it when they
change.

## Layers

Every request goes router → service → repository.

```mermaid
flowchart TD
    router["router.py"] -->|"calls one method"| service["service.py"]
    service -->|"checks permissions with"| authz["AuthorizationService"]
    service -->|"passes a function to"| runner["TransactionRunner"]
    runner -->|"gives it the repositories"| repository["repository.py"]
    repository --> model["model.py"]
```

| Layer | Does | May not import |
|---|---|---|
| Router | Parses the request, gets the signed-in user, calls its own service | Another domain's service, any repository or model, `database/`, SQLAlchemy |
| Service | Applies business rules and permission checks, combines repositories, decides what is one transaction | Any router or model, FastAPI, SQLAlchemy |
| Repository | Reads and writes one domain's records, returns plain objects from `entities.py` | Another domain's repository or model, any router, service or schema, FastAPI |

`backend/dependencies.py` builds the services for FastAPI. The transaction rules
are in [ADR 0003](../adr/0003-service-owned-transactions.md), and
[the launch sequence](backend-orchestrated-write-sequence.md) shows them in use.

The linter cannot check `auth.py`, `main.py` and `dependencies.py`, because they
are single files rather than packages.

## Which services use which repositories

A service may use any domain's repository. All of them except `OperatorService`,
which only signs people in, also check permissions through
`AuthorizationService`. `DayLogService` uses `WinchService` too, to reply with
the day after each step.

```mermaid
flowchart LR
    subgraph services["Services"]
        authz["AuthorizationService"]
        operator_s["OperatorService"]
        home_s["HomeService"]
        winch_s["WinchService"]
        day_log_s["DayLogService"]
        launch_s["LaunchService"]
        reset_s["ResetService"]
    end
    subgraph repositories["Repositories"]
        winch_r["winch"]
        operator_r["operator"]
        squadron_r["squadron"]
        day_log_r["day_log"]
        launch_r["launch"]
    end

    authz --> winch_r & operator_r
    operator_s --> operator_r & squadron_r
    home_s --> winch_r & day_log_r
    winch_s --> operator_r & day_log_r & launch_r
    day_log_s --> operator_r & day_log_r & launch_r
    day_log_s --> winch_s
    launch_s --> operator_r & day_log_r & launch_r
    reset_s --> day_log_r & launch_r
```

## Endpoints

The last column leaves out what the permission check reads. The inspection,
sign-on, cable check and finish all reply with the same response as `today`, and
the reads for that reply are left out too.

| Endpoint | Service method | Repositories |
|---|---|---|
| `GET /home` | `HomeService.get` | `winch`, `day_log` |
| `GET /winches/{winch_id}/today` | `WinchService.today` | `day_log`, `launch`, `operator` |
| `GET /winches/{winch_id}/export` | `WinchService.export` | `day_log`, `launch`, `operator` |
| `POST /winches/{winch_id}/inspection` | `DayLogService.sign_inspection` | `day_log`, `launch` |
| `POST /winches/{winch_id}/sign-on` | `DayLogService.sign_on` | `day_log`, `operator` |
| `POST /winches/{winch_id}/cable-check` | `DayLogService.sign_cable_check` | `day_log` |
| `POST /winches/{winch_id}/finish` | `DayLogService.finish` | `day_log` |
| `POST /winches/{winch_id}/launches` | `LaunchService.create_launch` | `day_log`, `launch` |
| `DELETE /winches/{winch_id}/launches/{launch_id}` | `LaunchService.undo` | `day_log`, `launch` |
| `POST /winches/{winch_id}/launches/{launch_id}/remarks` | `LaunchService.add_remark` | `launch` |
| `POST /winches/{winch_id}/launches/{launch_id}/repairs` | `LaunchService.add_repair` | `launch`, `operator` |
| `POST /dev/reset-testvgs` | `ResetService.reset` | `day_log`, `launch` |

`GET /health` has no service. It checks the database connection directly from
`main.py`.

## The stage of the day

`DayProgress` in `backend/domain/day_log/entities.py` works out how far a winch
has got from its day logs. The status in the winch picker, the `stage` in `today`
and the rules for each step all come from it, so the screen shown and the rule
enforced cannot disagree.

| Stage | When |
|---|---|
| `inspection` | Today's inspection has not been signed |
| `sign_on` | Inspected, but the caller is not the last person to sign on |
| `launch` | The caller is the last person to sign on |
| `finished` | The day has been finished, for everyone |

A request with wrong values gets 400 or 422. A request that no longer fits the
day, such as a second inspection, gets 409, which means the app is out of date. A
launch without a cable check or after the finish gets 400 (FR-020, FR-021).

## Packages

A lower package never imports a higher one.

```mermaid
flowchart TD
    domain["domain/"] --> database["database/"]
    database --> core["core/"]
```
