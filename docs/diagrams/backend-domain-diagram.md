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

A service may use any domain's repository. All of them except `OperatorService`'s
sign-in also check permissions through `AuthorizationService`.

```mermaid
flowchart LR
    subgraph services["Services"]
        authz["AuthorizationService"]
        operator_s["OperatorService"]
        squadron_s["SquadronService"]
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

    authz --> winch_r & operator_r & day_log_r
    operator_s --> operator_r & squadron_r
    squadron_s --> squadron_r
    winch_s --> winch_r & operator_r & squadron_r & day_log_r & launch_r
    day_log_s --> day_log_r
    launch_s --> launch_r & day_log_r
    reset_s --> day_log_r & launch_r
```

## Endpoints

The last column leaves out what the permission check reads.

| Endpoint | Service method | Repositories |
|---|---|---|
| `GET /operators/me` | `OperatorService.get_me` | none |
| `GET /operators/{service_no}` | `OperatorService.get` | none |
| `GET /squadrons/{squadron_id}/operators` | `OperatorService.list_for_squadron` | `squadron`, `operator` |
| `GET /squadrons/{squadron_id}/exists` | `SquadronService.exists` | `squadron` |
| `GET /winches/{winch_id}` | `WinchService.get` | none |
| `GET /squadrons/{squadron_id}/winches` | `WinchService.list_for_squadron` | `squadron`, `winch` |
| `GET /squadrons/{squadron_id}/winch_status` | `WinchService.statuses_for_squadron` | `squadron`, `winch`, `day_log` |
| `GET /winch/{winch_id}/bf_info` | `WinchService.brought_forward` | `launch`, `day_log` |
| `GET /winch/{winch_id}/day_data` | `WinchService.day_data` | `day_log`, `launch` |
| `GET /winch/{winch_id}/export_data` | `WinchService.export_data` | `squadron`, `operator`, `day_log`, `launch` |
| `POST /winch/{winch_id}/day_log` | `DayLogService.create` | `day_log` |
| `GET /winch/{winch_id}/day_log` | `DayLogService.list_for_day` | `day_log` |
| `GET /winch/{winch_id}/hours` | `DayLogService.latest_hours` | `day_log` |
| `POST /launches` | `LaunchService.create_launch` | `day_log`, `launch` |
| `POST /launches/corrections` | `LaunchService.create_corrections` | `day_log`, `launch` |
| `POST /launches/remarks` | `LaunchService.add_remark` | `launch` |
| `POST /launches/repairs` | `LaunchService.add_repair` | `launch` |
| `DELETE /launches/{launch_id}` | `LaunchService.delete` | `launch` |
| `GET /launches` | `LaunchService.list_for_day` | `launch` |
| `POST /dev/reset-testvgs` | `ResetService.reset` | `day_log`, `launch` |

`GET /health` has no service. It checks the database connection directly from
`main.py`.

## Packages

A lower package never imports a higher one.

```mermaid
flowchart TD
    domain["domain/"] --> database["database/"]
    database --> core["core/"]
```
