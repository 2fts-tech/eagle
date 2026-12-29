"""What the API answers, checked through real requests and a real database.

Launch permissions are in domain/launch/test_authorization_rules.py.

World: winches 1 and 2 belong to squadrons A and B. OP-A and OP-A2 are in A,
OP-B is in B. The caller is OP-A.
"""
import asyncio
from datetime import datetime, time, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

import httpx
import pytest
import pytest_asyncio
from fastapi.routing import APIRoute
from httpx import ASGITransport, AsyncClient

import auth
from auth import Principal, get_current_principal, get_refreshed_principal
from conftest import count_launches, count_remarks, count_repairs, count_steps, save_counters, save_in_day, save_world
from database.firestore import TransactionRunner
from dependencies import get_transaction_runner
from domain.day_log.repository import DayRepository
from domain.repositories import Repos
from domain.winch.repository import WinchRepository
from main import app

SQN_A, SQN_B, SQN_MISSING = "A VGS", "B VGS", "GHOST VGS"
DAY = "2026-06-06"
MORNING = datetime(2026, 6, 6, 9, 0, 0, tzinfo=timezone.utc)

WINCH_NOT_FOUND = "Winch not found"
WINCH_REFUSED = "Operator is not authorized for this winch"
OUTAGE = "Database temporarily unavailable; retry shortly."

OP_A = {"service_no": "OP-A", "name": "Operator OP-A", "squadron_id": SQN_A}


@pytest_asyncio.fixture
async def world(db):
    await save_world(db, {1: SQN_A, 2: SQN_B}, {"OP-A": SQN_A, "OP-A2": SQN_A, "OP-B": SQN_B})
    sign_in()
    return db


def sign_in(operator_sn: str | None = "OP-A", squadron_id: str = SQN_A, **extra) -> None:
    principal = Principal(subject="user", squadron_id=squadron_id, operator_sn=operator_sn, **extra)
    app.dependency_overrides[get_current_principal] = lambda: principal


async def call(method: str, path: str, **kwargs) -> httpx.Response:
    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
        return await ac.request(method, path, **kwargs)


def assert_refused(response: httpx.Response, status: int, detail: str) -> None:
    assert (response.status_code, response.json()) == (status, {"detail": detail})


async def seed_launch(
    db, number: int | None, *, winch_id: int = 1, squadron_id: str = SQN_A, timestamp: datetime = MORNING, **values
) -> None:
    """Save a launch, whose ID is its place in the day unless another is given."""
    launch = {"number": number, **values}
    if "id" not in launch:
        day = await db.document(f"winches/{winch_id}/days/{timestamp.date()}").get()
        launch["id"] = str(len(day.to_dict()["launches"]) + 1 if day.exists else 1)
    await save_in_day(db, timestamp, winch_id, squadron_id, launch=launch)


async def seed_step(
    db, step: str, *, winch_id: int = 1, squadron_id: str = SQN_A, timestamp: datetime = MORNING, **values
) -> None:
    await save_in_day(db, timestamp, winch_id, squadron_id, **{step: values})


async def open_today(db) -> None:
    """Sign today's inspection and cable check, so launches are allowed."""
    now = datetime.now(timezone.utc)
    await seed_step(db, "inspection", timestamp=now)
    await seed_step(db, "cable_check", timestamp=now)


async def record_launch(**overrides) -> httpx.Response:
    return await call("POST", "/winches/1/launches", json={"drum": "left", "is_burn": False, "driver_sn": "OP-A", **overrides})


async def save_user(db, service_no: str, name: str) -> None:
    await db.document("users", service_no).set({
        "auth_subject": f"user_{service_no}", "name": name, "squadron_id": SQN_A,
    })


async def count_users(db) -> int:
    return len([user async for user in db.collection("users").stream()])


# --- Every endpoint that names a winch ---

INSPECTION = {"left": 10, "right": 20, "hours": 315.6}

REPAIR_ID = str(uuid4())

WINCH_ENDPOINTS = [
    ("GET", "/winches/{winch}/export?day=" + DAY, None),
    ("GET", "/winches/{winch}/today", None),
    ("POST", "/winches/{winch}/inspection", INSPECTION),
    ("POST", "/winches/{winch}/sign-on", {"trainee_sn": None}),
    ("POST", "/winches/{winch}/cable-check", None),
    ("POST", "/winches/{winch}/finish", {"hours": 320.5}),
    ("POST", "/winches/{winch}/launches", {"drum": "left", "is_burn": False, "driver_sn": "OP-A"}),
    ("DELETE", "/winches/{winch}/launches/1", None),
    ("POST", "/winches/{winch}/remarks", {"id": str(uuid4()), "text": "PLF", "launch_id": None}),
    ("POST", "/winches/{winch}/repairs", {"id": REPAIR_ID, "text": "Rope", "launch_id": None, "signing_as": "worker"}),
    ("GET", "/winches/{winch}/repairs/" + REPAIR_ID, None),
    ("POST", "/winches/{winch}/repairs/" + REPAIR_ID + "/signatures", {"role": "worker"}),
    ("DELETE", "/winches/{winch}/repairs/" + REPAIR_ID, None),
]


@pytest.mark.asyncio
@pytest.mark.parametrize(("method", "path", "body"), WINCH_ENDPOINTS)
async def test_a_missing_winch_is_refused(method, path, body, world):
    assert_refused(await call(method, path.format(winch=999), json=body), 404, WINCH_NOT_FOUND)


@pytest.mark.asyncio
@pytest.mark.parametrize(("method", "path", "body"), WINCH_ENDPOINTS)
async def test_another_squadrons_winch_is_refused(method, path, body, world):
    await seed_launch(world, 1, squadron_id=SQN_B, winch_id=2, operator_sn="OP-B", timestamp=datetime.now(timezone.utc))

    assert_refused(await call(method, path.format(winch=2), json=body), 403, WINCH_REFUSED)
    assert (await count_launches(world), await count_steps(world)) == (1, 0)
    assert (await count_remarks(world), await count_repairs(world)) == (0, 0)


# --- Home ---


@pytest.mark.asyncio
async def test_home_shows_the_operator_and_how_far_each_of_their_winches_has_got(world):
    now = datetime.now(timezone.utc)
    await save_world(world, {3: SQN_A, 4: SQN_A, 5: SQN_A}, {})
    await seed_step(world, "inspection", winch_id=3, timestamp=now)
    await seed_step(world, "inspection", winch_id=4, timestamp=now)
    await seed_step(world, "sign_on", winch_id=4, timestamp=now)
    await seed_step(world, "finish_day", winch_id=5, timestamp=now)
    await seed_step(world, "finish_day", winch_id=1, timestamp=now - timedelta(days=1))
    await seed_step(world, "inspection", winch_id=2, timestamp=now, squadron_id=SQN_B)

    response = await call("GET", "/home")

    assert (response.status_code, response.json()) == (200, {"operator": OP_A, "winches": [
        {"id": 1, "registration": "W1", "status": "default"},
        {"id": 3, "registration": "W3", "status": "di_complete"},
        {"id": 4, "registration": "W4", "status": "in_use"},
        {"id": 5, "registration": "W5", "status": "day_finished"},
    ]})


# --- People ---


@pytest.mark.asyncio
async def test_looking_up_a_number_gives_only_the_persons_initials(world):
    await save_user(world, "CDT-3042", "emily jane Clack")

    response = await call("GET", "/people/CDT-3042")

    assert (response.status_code, response.json()) == (200, {"initials": "E.J.C."})


@pytest.mark.asyncio
@pytest.mark.parametrize("service_no", ["GHOST", "OP-B", "op-a2", "OP%2FA2", "__x__"])
async def test_a_number_from_another_squadron_is_refused_like_an_unknown_one(service_no, world):
    assert_refused(await call("GET", f"/people/{service_no}"), 404,
                   "No one in your squadron has that number. Check it.")


# --- A winch's day ---

ANN, AMY = ({"service_no": sn, "name": f"Operator {sn}"} for sn in ("OP-A", "OP-A2"))


@pytest.mark.asyncio
async def test_today_has_everything_a_winch_tab_shows(world):
    today = datetime.now(timezone.utc).date()
    nine = datetime.combine(today, time(9), timezone.utc)
    brought_forward = {"left": 3156, "right": None, "hours": 315.6}
    await seed_step(world, "finish_day", hours=315.6, timestamp=nine - timedelta(days=1))
    await seed_launch(world, 3156, timestamp=nine - timedelta(days=1))
    await save_in_day(world, nine, 1, SQN_A, brought_forward=brought_forward)
    await seed_step(world, "inspection", hours=316.0, timestamp=nine)
    await seed_step(world, "cable_check", timestamp=nine)
    await seed_step(world, "sign_on", trainee="OP-A2", timestamp=nine)
    await seed_launch(world, 3157, id="2", timestamp=nine + timedelta(minutes=15))
    await seed_launch(world, None, id="3", timestamp=nine + timedelta(minutes=30), operator_sn="OP-A2")
    await seed_launch(world, 1, id="4", timestamp=nine + timedelta(minutes=45), drum="right")

    response = await call("GET", "/winches/1/today")

    assert (response.status_code, response.json()) == (200, {
        "winch": {"id": 1, "registration": "W1"},
        "day": f"{today}",
        "stage": "launch",
        "brought_forward": brought_forward,
        "inspection_hours": 316.0,
        "finish_hours": None,
        "cable_check_signed": True,
        "signed_on": {"operator": ANN, "trainee_sn": "OP-A2"},
        "launches": {
            "left": [
                {"id": "2", "number": 3157, "is_burn": False, "launched_at": f"{today}T09:15:00Z",
                 "driver_sn": "OP-A"},
                {"id": "3", "number": None, "is_burn": True, "launched_at": f"{today}T09:30:00Z",
                 "driver_sn": "OP-A2"},
            ],
            "right": [
                {"id": "4", "number": 1, "is_burn": False, "launched_at": f"{today}T09:45:00Z",
                 "driver_sn": "OP-A"},
            ],
        },
        "remarks": [],
        "repairs": [],
    })


@pytest.mark.asyncio
async def test_today_on_a_winch_that_has_never_been_used(world):
    response = await call("GET", "/winches/1/today")

    assert (response.status_code, response.json()) == (200, {
        "winch": {"id": 1, "registration": "W1"},
        "day": f"{datetime.now(timezone.utc).date()}",
        "stage": "inspection",
        "brought_forward": {"left": None, "right": None, "hours": None},
        "inspection_hours": None,
        "finish_hours": None,
        "cable_check_signed": False,
        "signed_on": None,
        "launches": {"left": [], "right": []},
        "remarks": [],
        "repairs": [],
    })


@pytest.mark.asyncio
async def test_yesterdays_day_does_not_carry_on_into_today(world):
    yesterday = datetime.now(timezone.utc) - timedelta(days=1)
    for step in ("inspection", "cable_check", "sign_on"):
        await seed_step(world, step, timestamp=yesterday)

    today = (await call("GET", "/winches/1/today")).json()

    assert today["stage"] == "inspection"
    assert (today["cable_check_signed"], today["signed_on"]) == (False, None)


@pytest.mark.asyncio
async def test_a_finished_winch_shows_its_hours_to_everyone(world):
    now = datetime.now(timezone.utc)
    await seed_step(world, "inspection", hours=316.0, timestamp=now)
    await seed_step(world, "finish_day", hours=320.5, timestamp=now)
    sign_in("OP-A2")

    today = (await call("GET", "/winches/1/today")).json()

    assert (today["stage"], today["inspection_hours"], today["finish_hours"]) == ("finished", 316.0, 320.5)
    assert today["brought_forward"]["hours"] is None, "today's readings are not brought forward"


# --- Each step of the day ---


async def take(step: str, body: dict | None = None) -> httpx.Response:
    return await call("POST", f"/winches/1/{step}", json=body)


@pytest.mark.asyncio
async def test_each_step_moves_the_day_on(world):
    inspected = await take("inspection", INSPECTION)
    signed_on = await take("sign-on", {"trainee_sn": "OP-A2"})
    checked = await take("cable-check")
    finished = await take("finish", {"hours": 320.5})

    assert [response.status_code for response in (inspected, signed_on, checked, finished)] == [200] * 4
    before = {
        "winch": {"id": 1, "registration": "W1"},
        "day": f"{datetime.now(timezone.utc).date()}",
        "stage": "sign_on",
        "brought_forward": {"left": 10, "right": 20, "hours": None},
        "inspection_hours": 315.6,
        "finish_hours": None,
        "cable_check_signed": False,
        "signed_on": None,
        "launches": {"left": [], "right": []},
        "remarks": [],
        "repairs": [],
    }
    assert inspected.json() == before
    after_sign_on = {**before, "stage": "launch", "signed_on": {"operator": ANN, "trainee_sn": "OP-A2"}}
    assert signed_on.json() == after_sign_on
    assert checked.json() == {**after_sign_on, "cable_check_signed": True}
    assert finished.json() == {**after_sign_on, "cable_check_signed": True, "stage": "finished", "finish_hours": 320.5}


@pytest.mark.asyncio
async def test_a_step_out_of_order_or_already_taken_is_a_conflict(world):
    no_inspection = "Today's inspection has not been signed yet."
    for step, body in (("sign-on", {"trainee_sn": None}), ("cable-check", None), ("finish", {"hours": 1})):
        assert_refused(await take(step, body), 409, no_inspection)
    await take("inspection", INSPECTION)
    assert_refused(await take("inspection", INSPECTION), 409, "The inspection has already been signed today.")
    await take("cable-check")
    assert_refused(await take("cable-check"), 409, "The cable check has already been signed today.")
    assert_refused(await take("finish", {"hours": 315.6}), 400, "Finish hours must be greater than the inspection's 315.6.")
    await take("finish", {"hours": 320.5})
    for step, body in (("sign-on", {"trainee_sn": None}), ("cable-check", None), ("finish", {"hours": 400})):
        assert_refused(await take(step, body), 409, "The day has already been finished.")

    assert await count_steps(world) == 3, "each step once"


@pytest.mark.asyncio
@pytest.mark.parametrize("changes", [
    {"left": -1}, {"left": 1.5}, {"left": 2147483648}, {"left": None}, {"right": -1}, {"right": "many"},
    {"hours": -0.1}, {"hours": None},
])
async def test_an_inspection_needs_sensible_numbers(changes, world):
    assert (await take("inspection", {**INSPECTION, **changes})).status_code == 422
    assert await count_steps(world) == 0


@pytest.mark.asyncio
@pytest.mark.parametrize(("step", "body"), [
    ("inspection", {"left": 1, "right": 1}), ("inspection", {"left": 1, "hours": 1}), ("inspection", {"right": 1, "hours": 1}),
    ("sign-on", {}), ("finish", {}), ("finish", {"hours": -1}),
])
async def test_a_step_needs_all_its_values(step, body, world):
    await open_today(world)

    assert (await take(step, body)).status_code == 422


@pytest.mark.asyncio
async def test_no_inspection_is_saved_if_a_correction_fails(world):
    with patch.object(WinchRepository, "save_counters", autospec=True, side_effect=RuntimeError("lost the database")):
        response = await take("inspection", INSPECTION)

    assert response.status_code == 500
    assert await count_steps(world) == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("trainee", ["", "OP-A2/days/x", "..", "__x__"])
async def test_a_trainee_number_that_cannot_exist_is_refused_like_any_other(trainee, world):
    await open_today(world)

    assert_refused(await take("sign-on", {"trainee_sn": trainee}), 400,
                   "The trainee must be another operator in this winch's squadron.")
    assert await count_steps(world) == 2


# --- Launches ---


@pytest.mark.asyncio
async def test_launch_numbers_run_in_order_for_each_drum(world):
    await open_today(world)

    left = [(await record_launch()).json()["number"] for _ in range(5)]
    right = (await record_launch(drum="right")).json()["number"]

    assert left == [1, 2, 3, 4, 5]
    assert right == 1


@pytest.mark.asyncio
async def test_burn_has_no_number_and_uses_none_up(world):
    await open_today(world)

    numbers = [(await record_launch(is_burn=burn)).json()["number"] for burn in (False, True, True, False)]

    assert numbers == [1, None, None, 2]


@pytest.mark.asyncio
@pytest.mark.parametrize("corrected", [20, 150])
async def test_next_launch_follows_a_correction_up_or_down(corrected, world):
    await save_counters(world, 1, left=100, right=None, hours=None)

    await take("inspection", {**INSPECTION, "left": corrected})
    await take("cable-check")

    assert (await record_launch()).json()["number"] == corrected + 1


@pytest.mark.asyncio
async def test_launch_under_a_trainee_from_another_squadron_is_refused(world):
    await open_today(world)
    await seed_step(world, "sign_on", trainee="OP-B", timestamp=datetime.now(timezone.utc))

    assert_refused(await record_launch(driver_sn="OP-B"), 403, "Operator is outside your authorized squadron")
    assert await count_launches(world) == 0


@pytest.mark.asyncio
async def test_changing_the_trainee_leaves_earlier_launches_under_the_old_one(world):
    await save_user(world, "OP-A3", "Sam Patel")
    await open_today(world)
    await take("sign-on", {"trainee_sn": "OP-A2"})
    await record_launch(driver_sn="OP-A2")

    today = (await take("sign-on", {"trainee_sn": "OP-A3"})).json()

    assert today["signed_on"] == {"operator": ANN, "trainee_sn": "OP-A3"}
    assert [launch["driver_sn"] for launch in today["launches"]["left"]] == ["OP-A2"]
    assert_refused(await record_launch(driver_sn="OP-A2"), 403, "Operator does not match the authenticated user")
    assert (await record_launch(driver_sn="OP-A3")).status_code == 201


@pytest.mark.asyncio
async def test_a_new_launch_looks_the_same_as_when_the_day_is_read_again(world):
    await open_today(world)
    await seed_step(world, "sign_on", trainee="OP-A2", timestamp=datetime.now(timezone.utc))

    recorded = await record_launch(driver_sn="OP-A2")

    launch = recorded.json()
    assert recorded.status_code == 201
    assert launch == {"id": launch["id"], "number": 1, "is_burn": False, "launched_at": launch["launched_at"],
                      "driver_sn": "OP-A2"}
    assert launch["launched_at"].endswith("Z")
    assert (await call("GET", "/winches/1/today")).json()["launches"]["left"] == [launch]


@pytest.mark.asyncio
@pytest.mark.parametrize("changes", [{"drum": "middle"}, {"drum": None}, {"driver_sn": None}, {"is_burn": "maybe"}])
async def test_a_launch_needs_a_drum_and_a_driver(changes, world):
    await open_today(world)

    assert (await record_launch(**changes)).status_code == 422
    assert await count_launches(world) == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("driver", ["", "OP-A/days/x", "..", "__x__"])
async def test_a_driver_number_that_cannot_exist_is_refused_like_any_other(driver, world):
    await open_today(world)

    assert_refused(await record_launch(driver_sn=driver), 404, "Operator not found")
    assert await count_launches(world) == 0


# --- Undo ---


async def undo(launch_id: str) -> httpx.Response:
    return await call("DELETE", f"/winches/1/launches/{launch_id}")


@pytest.mark.asyncio
@pytest.mark.parametrize("is_burn", [False, True])
async def test_undoing_the_latest_launch_frees_its_number(is_burn, world):
    await open_today(world)
    first = (await record_launch()).json()
    second = (await record_launch(is_burn=is_burn)).json()
    await record_launch(drum="right")

    response = await undo(second["id"])

    assert (response.status_code, response.content) == (204, b"")
    assert (await call("GET", "/winches/1/today")).json()["launches"]["left"] == [first]
    assert (await record_launch()).json()["number"] == 2


@pytest.mark.asyncio
async def test_only_todays_latest_launch_on_a_drum_can_be_undone(world):
    refused = "Only the latest launch on a drum can be undone, and this one no longer is."
    now = datetime.now(timezone.utc)
    await seed_launch(world, 1, id="other-winch", winch_id=2, squadron_id=SQN_B, timestamp=now)
    await seed_launch(world, 2, id="yesterday", timestamp=now - timedelta(days=1))
    await take("inspection", INSPECTION)
    await take("cable-check")
    older, latest = (await record_launch()).json()["id"], (await record_launch()).json()["id"]

    for launch_id in ("other-winch", "yesterday", older, "999", "a.b"):
        assert_refused(await undo(launch_id), 409, refused)
    assert await count_launches(world) == 4

    assert (await undo(latest)).status_code == 204
    assert_refused(await undo(latest), 409, refused)

    await take("finish", {"hours": 400})
    assert_refused(await undo(older), 409, "The day has already been finished.")
    assert await count_launches(world) == 3


@pytest.mark.asyncio
async def test_undoing_a_launch_deletes_its_remarks_and_no_others(world):
    await open_today(world)
    first, second = (await record_launch()).json()["id"], (await record_launch()).json()["id"]
    kept = [(await add_remark("first", first)).json(), (await add_remark("general")).json()]
    await add_remark("second", second)
    await add_remark("second again", second)

    assert (await undo(second)).status_code == 204

    assert (await call("GET", "/winches/1/today")).json()["remarks"] == kept
    assert await count_remarks(world) == 2


@pytest.mark.asyncio
async def test_undoing_a_launch_keeps_its_repairs_signed_or_not(world):
    await open_today(world)
    launch = (await record_launch()).json()["id"]
    signed, unsigned = [(await add_repair(text, launch, "worker")).json() for text in ("Rope", "Shackle")]
    sign_in("OP-A2")
    signed = (await sign_repair(signed["id"], "supervisor")).json()

    assert (await undo(launch)).status_code == 204

    assert await todays_repairs() == [
        {**repair, "launch_id": None, "can_delete": False} for repair in (signed, unsigned)
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("fails", [(DayRepository, "delete_launch"), (WinchRepository, "save_counters")])
async def test_an_undo_that_fails_deletes_nothing(fails, world):
    await open_today(world)
    launch = (await record_launch()).json()["id"]
    await add_remark("PLF", launch)
    await add_repair("Rope", launch)
    before = (await call("GET", "/winches/1/today")).json()

    with patch.object(*fails, autospec=True, side_effect=RuntimeError("lost the database")):
        assert (await undo(launch)).status_code == 500

    assert (await call("GET", "/winches/1/today")).json() == before
    assert (len(before["launches"]["left"]), len(before["remarks"])) == (1, 1)
    assert before["repairs"][0]["launch_id"] == launch
    assert (await record_launch()).json()["number"] == 2


# --- Remarks ---


async def add_remark(text: str = "PLF", launch_id: str | None = None, remark_id: str | None = None) -> httpx.Response:
    body = {"id": remark_id or str(uuid4()), "text": text, "launch_id": launch_id}
    return await call("POST", "/winches/1/remarks", json=body)


@pytest.mark.asyncio
async def test_remarks_are_listed_in_today_and_the_export_with_and_without_a_launch(world):
    await open_today(world)
    launch = (await record_launch()).json()

    added = [await add_remark(" Late release\n", launch["id"]), await add_remark("Windy")]

    assert [response.status_code for response in added] == [201, 201]
    remarks = [response.json() for response in added]
    assert remarks == [
        {"id": remarks[0]["id"], "text": "Late release", "launch_id": launch["id"], "added_at": remarks[0]["added_at"]},
        {"id": remarks[1]["id"], "text": "Windy", "launch_id": None, "added_at": remarks[1]["added_at"]},
    ]
    today = (await call("GET", "/winches/1/today")).json()
    export = (await call("GET", f"/winches/1/export?day={today['day']}")).json()
    assert today["remarks"] == export["remarks"] == remarks


@pytest.mark.asyncio
async def test_a_remark_sent_again_after_a_lost_reply_is_saved_once(world):
    await open_today(world)
    remark_id = str(uuid4())
    first = await add_remark("Windy", remark_id=remark_id)
    await take("finish", {"hours": 400})

    again = await add_remark("Windy", remark_id=remark_id)

    assert (again.status_code, again.json()) == (201, first.json())
    assert first.json()["id"] == remark_id
    assert await count_remarks(world) == 1


@pytest.mark.asyncio
async def test_a_remark_needs_one_of_todays_launches_on_that_winch(world):
    now = datetime.now(timezone.utc)
    await seed_launch(world, 1, id="other-winch", winch_id=2, squadron_id=SQN_B, timestamp=now)
    await seed_launch(world, 2, id="yesterday", timestamp=now - timedelta(days=1))
    await open_today(world)
    undone = (await record_launch()).json()["id"]
    await undo(undone)

    for launch_id in ("other-winch", "yesterday", undone, ""):
        assert_refused(await add_remark(launch_id=launch_id), 404, "Launch not found")
    assert await count_remarks(world) == 0


@pytest.mark.asyncio
async def test_remarks_are_refused_outside_the_day(world):
    assert_refused(await add_remark(), 409, "Today's inspection has not been signed yet.")
    await take("inspection", INSPECTION)
    kept = (await add_remark()).json()
    finished = (await take("finish", {"hours": 400})).json()
    assert_refused(await add_remark(), 409, "The day has already been finished.")

    assert finished["remarks"] == [kept]
    assert await count_remarks(world) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("body", [
    {"text": ""}, {"text": " \n"}, {"text": None}, {"text": ...}, {"text": "x" * 1001},
    {"launch_id": ...}, {"id": ...}, {"id": "a/b"},
], ids=["empty", "blank", "null", "no-text", "too-long", "no-launch-id", "no-id", "not-a-uuid"])
async def test_a_remark_needs_an_id_and_text_and_says_whether_it_has_a_launch(body, world):
    await open_today(world)
    body = {"id": str(uuid4()), "text": "PLF", "launch_id": None} | body
    body = {name: value for name, value in body.items() if value is not ...}

    assert (await call("POST", "/winches/1/remarks", json=body)).status_code == 422
    assert await count_remarks(world) == 0


# --- Repairs ---


async def add_repair(
    text: str = "New rope", launch_id: str | None = None, signing_as: str | None = None, repair_id: str | None = None,
) -> httpx.Response:
    body = {"id": repair_id or str(uuid4()), "text": text, "launch_id": launch_id, "signing_as": signing_as}
    return await call("POST", "/winches/1/repairs", json=body)


async def sign_repair(repair_id: str, role: str | None) -> httpx.Response:
    return await call("POST", f"/winches/1/repairs/{repair_id}/signatures", json={"role": role})


async def delete_repair(repair_id: str) -> httpx.Response:
    return await call("DELETE", f"/winches/1/repairs/{repair_id}")


async def todays_repairs() -> list[dict]:
    return (await call("GET", "/winches/1/today")).json()["repairs"]


@pytest.mark.asyncio
async def test_repairs_are_listed_in_today_with_who_has_signed(world):
    await open_today(world)
    launch = (await record_launch()).json()

    added = [await add_repair(" New rope\n", launch["id"], "worker"), await add_repair("Shackle", None, "supervisor"),
             await add_repair("Weak link")]

    assert [response.status_code for response in added] == [201] * 3
    repairs = [response.json() for response in added]
    assert repairs == [
        {"id": repairs[0]["id"], "text": "New rope", "launch_id": launch["id"], "added_at": repairs[0]["added_at"],
         "worker": ANN, "supervisor": None, "can_delete": True},
        {"id": repairs[1]["id"], "text": "Shackle", "launch_id": None, "added_at": repairs[1]["added_at"],
         "worker": None, "supervisor": ANN, "can_delete": True},
        {"id": repairs[2]["id"], "text": "Weak link", "launch_id": None, "added_at": repairs[2]["added_at"],
         "worker": None, "supervisor": None, "can_delete": True},
    ]
    assert await todays_repairs() == repairs
    sign_in("OP-A2")
    assert await todays_repairs() == [{**repair, "can_delete": False} for repair in repairs]


@pytest.mark.asyncio
async def test_a_signer_can_read_one_repair(world):
    await open_today(world)
    launch = (await record_launch(drum="right")).json()
    repair = (await add_repair("New rope", launch["id"], "worker")).json()
    sign_in("OP-A2")

    response = await call("GET", f"/winches/1/repairs/{repair['id']}")

    assert (response.status_code, response.json()) == (200, {
        **repair, "can_delete": False, "registration": "W1", "day": f"{datetime.now(timezone.utc).date()}", "added_by": ANN,
        "launch": {"drum": "right", "number": 1},
    })


@pytest.mark.asyncio
async def test_a_repair_that_does_not_exist_is_not_found(world):
    for method, path, body in (("GET", "", None), ("POST", "/signatures", {"role": "worker"}), ("DELETE", "", None)):
        assert_refused(await call(method, f"/winches/1/repairs/{REPAIR_ID}{path}", json=body), 404, "Repair not found")
        assert (await call(method, f"/winches/1/repairs/not-a-uuid{path}", json=body)).status_code == 422


@pytest.mark.asyncio
async def test_two_people_sign_a_repair(world):
    await open_today(world)
    repair = (await add_repair()).json()

    worked = await sign_repair(repair["id"], "worker")
    assert_refused(await sign_repair(repair["id"], "supervisor"), 400,
                   "You signed as the worker, so someone else must be the supervisor.")
    sign_in("OP-A2")
    assert_refused(await sign_repair(repair["id"], "worker"), 409, "Someone else has already signed as the worker.")
    supervised = await sign_repair(repair["id"], "supervisor")
    again = await sign_repair(repair["id"], "supervisor")

    assert [response.status_code for response in (worked, supervised, again)] == [200] * 3
    assert worked.json() == {**repair, "worker": ANN}
    assert supervised.json() == again.json() == {
        **repair, "worker": ANN, "supervisor": AMY, "can_delete": False,
    }
    assert await todays_repairs() == [supervised.json()]


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["driver", None])
async def test_a_signature_needs_a_role(role, world):
    await open_today(world)
    repair = (await add_repair()).json()

    assert (await sign_repair(repair["id"], role)).status_code == 422
    assert await todays_repairs() == [repair]


@pytest.mark.asyncio
async def test_a_repair_can_be_deleted_by_whoever_added_it_until_someone_else_signs(world):
    await open_today(world)
    signed, deleted = [(await add_repair(signing_as="worker")).json()["id"] for _ in range(2)]
    sign_in("OP-A2")
    assert_refused(await delete_repair(deleted), 403, "Only the person who added a repair can delete it.")
    await sign_repair(signed, "supervisor")
    sign_in("OP-A")

    response = await delete_repair(deleted)

    assert (response.status_code, response.content) == (204, b"")
    assert_refused(await delete_repair(signed), 409, "Someone else has signed this repair, so it cannot be deleted.")
    assert [(repair["id"], repair["can_delete"]) for repair in await todays_repairs()] == [(signed, False)]


@pytest.mark.asyncio
async def test_the_day_can_be_finished_once_every_repair_is_signed_or_deleted(world):
    await take("inspection", INSPECTION)
    signed, deleted = [(await add_repair(signing_as="worker")).json()["id"] for _ in range(2)]
    refused = "Every repair must be signed by its worker and its supervisor, or deleted, first."

    assert_refused(await take("finish", {"hours": 400}), 409, refused)
    await delete_repair(deleted)
    assert_refused(await take("finish", {"hours": 400}), 409, refused)
    sign_in("OP-A2")
    await sign_repair(signed, "supervisor")
    finished = await take("finish", {"hours": 400})

    assert (finished.status_code, finished.json()["stage"]) == (200, "finished")
    assert [repair["id"] for repair in finished.json()["repairs"]] == [signed]


@pytest.mark.asyncio
async def test_a_repair_sent_again_after_a_lost_reply_is_saved_once(world):
    await open_today(world)
    first = await add_repair("New rope", None, "worker", REPAIR_ID)

    again = await add_repair("New rope", None, "worker", REPAIR_ID)

    assert (again.status_code, again.json()) == (201, first.json())
    assert first.json()["id"] == REPAIR_ID
    assert await count_repairs(world) == 1


@pytest.mark.asyncio
async def test_a_repair_needs_one_of_todays_launches_on_that_winch(world):
    now = datetime.now(timezone.utc)
    await seed_launch(world, 1, id="other-winch", winch_id=2, squadron_id=SQN_B, timestamp=now)
    await seed_launch(world, 2, id="yesterday", timestamp=now - timedelta(days=1))
    await open_today(world)
    undone = (await record_launch()).json()["id"]
    await undo(undone)

    for launch_id in ("other-winch", "yesterday", undone, ""):
        assert_refused(await add_repair(launch_id=launch_id), 404, "Launch not found")
    assert await count_repairs(world) == 0


@pytest.mark.asyncio
async def test_repairs_are_refused_outside_the_day(world):
    assert_refused(await add_repair(), 409, "Today's inspection has not been signed yet.")
    await take("inspection", INSPECTION)
    await take("finish", {"hours": 400})
    assert_refused(await add_repair(), 409, "The day has already been finished.")

    assert await count_repairs(world) == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("body", [
    {"text": ""}, {"text": " \n"}, {"text": "x" * 1001}, {"launch_id": ...}, {"id": ...}, {"id": "a/b"},
    {"signing_as": ...}, {"signing_as": "driver"},
], ids=["empty", "blank", "too-long", "no-launch-id", "no-id", "not-a-uuid", "no-role", "wrong-role"])
async def test_a_repair_needs_an_id_and_text_and_says_who_the_caller_was(body, world):
    await open_today(world)
    body = {"id": str(uuid4()), "text": "Rope", "launch_id": None, "signing_as": None} | body
    body = {name: value for name, value in body.items() if value is not ...}

    assert (await call("POST", "/winches/1/repairs", json=body)).status_code == 422
    assert await count_repairs(world) == 0


# --- Export ---


@pytest.mark.asyncio
async def test_export_has_everything_the_spreadsheet_needs(world):
    moved = {"service_no": "OP-B", "name": "OP-B"}  # now in another squadron
    await save_in_day(world, MORNING, 1, SQN_A, brought_forward={"left": 3156, "right": None, "hours": 310.0})
    await seed_step(world, "inspection", hours=315.6, timestamp=MORNING - timedelta(hours=1))
    await seed_step(world, "cable_check", service_no="OP-A2", timestamp=MORNING)
    await seed_step(world, "sign_on", trainee="OP-A2", timestamp=MORNING + timedelta(hours=1))
    await seed_step(world, "sign_on", service_no="OP-B", timestamp=MORNING + timedelta(hours=2))
    await seed_step(world, "finish_day", hours=320.1, timestamp=MORNING + timedelta(hours=8))
    await seed_launch(world, 3156, timestamp=MORNING - timedelta(days=1))
    await seed_launch(world, 3157)
    await seed_launch(world, None, operator_sn="OP-B", timestamp=MORNING + timedelta(minutes=1))
    await seed_launch(world, 7, drum="right", timestamp=MORNING + timedelta(minutes=2))

    response = await call("GET", f"/winches/1/export?day={DAY}")

    assert (response.status_code, response.json()) == (200, {
        "squadron_id": SQN_A,
        "winch": {"id": 1, "registration": "W1"},
        "day": DAY,
        "brought_forward": {"left": 3156, "right": None},
        "inspection_hours": 315.6,
        "finish_hours": 320.1,
        "inspected_by": ANN,
        "cable_checked_by": AMY,
        "sign_ons": [
            {"operator": ANN, "trainee": AMY, "signed_on_at": "2026-06-06T10:00:00Z"},
            {"operator": moved, "trainee": None, "signed_on_at": "2026-06-06T11:00:00Z"},
        ],
        "launches": {
            "left": [
                {"id": "1", "number": 3157, "is_burn": False, "launched_at": "2026-06-06T09:00:00Z",
                 "driver": ANN, "repairs": []},
                {"id": "2", "number": None, "is_burn": True, "launched_at": "2026-06-06T09:01:00Z",
                 "driver": moved, "repairs": []},
            ],
            "right": [
                {"id": "3", "number": 7, "is_burn": False, "launched_at": "2026-06-06T09:02:00Z",
                 "driver": ANN, "repairs": []},
            ],
        },
        "remarks": [],
    })


@pytest.mark.asyncio
async def test_export_of_a_day_with_no_records_is_empty(world):
    await seed_step(world, "inspection", hours=315.6, timestamp=MORNING - timedelta(days=1))
    await seed_launch(world, 1, timestamp=MORNING + timedelta(days=1))

    response = await call("GET", f"/winches/1/export?day={DAY}")

    assert (response.status_code, response.json()) == (200, {
        "squadron_id": SQN_A,
        "winch": {"id": 1, "registration": "W1"},
        "day": DAY,
        "brought_forward": {"left": None, "right": None},
        "inspection_hours": None,
        "finish_hours": None,
        "inspected_by": None,
        "cable_checked_by": None,
        "sign_ons": [],
        "launches": {"left": [], "right": []},
        "remarks": [],
    })


@pytest.mark.asyncio
async def test_a_correction_the_next_morning_is_not_exported_as_a_launch(world):
    yesterday = datetime.now(timezone.utc) - timedelta(days=1)
    noon = yesterday.replace(hour=12)
    await seed_step(world, "inspection", hours=1, timestamp=noon)
    await seed_launch(world, 100, timestamp=noon)
    await seed_step(world, "finish_day", hours=2, timestamp=noon)
    await save_counters(world, 1, left=100, right=None, hours=2)
    path = f"/winches/1/export?day={yesterday.date()}"
    before = (await call("GET", path)).json()

    assert (await take("inspection", {"left": 150, "right": 7, "hours": 3})).status_code == 200

    assert [launch["number"] for launch in before["launches"]["left"]] == [100]
    assert (await call("GET", path)).json() == before


# --- Records that are not what they should be ---


@pytest.mark.asyncio
@pytest.mark.parametrize("damage", [
    {"inspection": {"hours": 1.0}}, {"launches": {"a": {"number": 1}}}, {"brought_forward": {"left": "many"}},
], ids=["incomplete-step", "incomplete-launch", "wrong-type"])
async def test_a_damaged_day_is_an_error_and_is_left_as_it_was(damage, world):
    await open_today(world)
    ref = world.document(f"winches/1/days/{datetime.now(timezone.utc).date()}")
    await ref.update(damage)
    before = (await ref.get()).to_dict()

    assert (await call("GET", "/winches/1/today")).status_code == 500
    assert (await record_launch()).status_code == 500
    assert (await take("finish", {"hours": 400})).status_code == 500
    assert (await ref.get()).to_dict() == before


# --- Development reset ---


@pytest.mark.asyncio
@pytest.mark.parametrize(("admins", "environment", "status", "detail"), [
    pytest.param("SOMEONE", "local", 403, "Administrator access is required", id="not-an-admin"),
    pytest.param("SOMEONE", "production", 403, "Administrator access is required", id="not-an-admin-in-production"),
    pytest.param("OP-A", "production", 404, "Development reset is unavailable", id="admin-in-production"),
])
async def test_reset_is_refused(admins, environment, status, detail, world, monkeypatch):
    monkeypatch.setenv("ADMIN_OPERATOR_SERVICE_NOS", admins)
    monkeypatch.setenv("ENVIRONMENT", environment)
    await seed_launch(world, 1, squadron_id="testvgs", winch_id=101)

    assert_refused(await call("POST", "/dev/reset-testvgs"), status, detail)
    assert await count_launches(world) == 1


@pytest.mark.asyncio
async def test_admin_can_reset_locally(world, monkeypatch):
    monkeypatch.setenv("ADMIN_OPERATOR_SERVICE_NOS", "SOMEONE, OP-A")
    monkeypatch.setenv("ENVIRONMENT", "local")
    assert_refused(await call("POST", "/dev/reset-testvgs"), 404, WINCH_NOT_FOUND)
    await save_world(world, {101: "testvgs", 102: "testvgs"}, {})

    response = await call("POST", "/dev/reset-testvgs")

    assert (response.status_code, response.json()) == (200, {
        "squadron_id": "testvgs",
        "winches_reset": 2,
        "finish_day": (datetime.now(timezone.utc) - timedelta(days=1)).date().isoformat(),
        "launches_created": 4,
    })


# --- Signing in ---

CLERK_PROFILE = {
    "first_name": "Jane", "last_name": "Smith",
    "public_metadata": {"operator_sn": "NEW-1", "squadron_id": SQN_A},
}


@pytest.fixture
def clerk(monkeypatch):
    """Sign in with a real bearer token header. Only token decoding and Clerk's reply are faked."""
    app.dependency_overrides.pop(get_current_principal)
    app.dependency_overrides.pop(get_refreshed_principal)
    for name in ("CLERK_ISSUER", "CLERK_AUDIENCE", "CLERK_JWKS_URL", "CLERK_SECRET_KEY"):
        monkeypatch.setenv(name, "test")
    monkeypatch.setattr(auth, "_decode_token", lambda token, **config: {"sub": token})
    real_client = httpx.AsyncClient

    def reply_with(reply):
        def handler(request):
            reply_with.requests += 1
            if isinstance(reply, Exception):
                raise reply
            return reply

        transport = httpx.MockTransport(handler)
        monkeypatch.setattr(httpx, "AsyncClient", lambda **options: real_client(transport=transport, **options))

    reply_with.requests = 0
    reply_with(httpx.Response(200, json=CLERK_PROFILE))
    return reply_with


ELSEWHERE = f"/winches/1/export?day={DAY}"


async def get_home(subject: str = "new_user", path: str = "/home") -> httpx.Response:
    return await call("GET", path, headers={"Authorization": f"Bearer {subject}"})


@pytest.mark.asyncio
@pytest.mark.parametrize(("subject", "service_no", "path", "asked"), [
    pytest.param("user_OP-A", "OP-A", "/home", 1, id="home-refreshes-a-known-user"),
    pytest.param("new_user", "NEW-1", "/home", 1, id="home-adds-a-new-user"),
    pytest.param("user_OP-A", "OP-A", ELSEWHERE, 0, id="known-user-elsewhere"),
    pytest.param("new_user", "NEW-1", ELSEWHERE, 1, id="new-user-elsewhere"),
])
async def test_clerk_is_asked_by_home_or_about_a_new_user(subject, service_no, path, asked, world, clerk):
    clerk(httpx.Response(200, json={
        **CLERK_PROFILE, "public_metadata": {"service_no": service_no, "squadron_id": SQN_A},
    }))

    assert (await get_home(subject, path)).status_code == 200
    assert clerk.requests == asked


@pytest.mark.asyncio
async def test_first_sign_in_creates_the_operator(world, clerk):
    response = await get_home()

    assert (response.status_code, response.json()["operator"]) == (200, {
        "service_no": "NEW-1", "name": "Jane Smith", "squadron_id": SQN_A,
    })
    assert (await world.document("users/NEW-1").get()).to_dict() == {
        "auth_subject": "new_user", "name": "Jane Smith", "squadron_id": SQN_A,
    }


@pytest.mark.asyncio
async def test_a_new_users_first_two_requests_can_arrive_together(world, clerk):
    responses = await asyncio.gather(get_home(), get_home(path=ELSEWHERE))

    assert [response.status_code for response in responses] == [200, 200]
    assert await count_users(world) == 4


@pytest.mark.asyncio
@pytest.mark.parametrize("path", ["/home", ELSEWHERE])
async def test_a_login_with_two_users_is_refused(path, world, clerk):
    await world.document("users/OP-A2").update({"auth_subject": "user_OP-A"})

    assert_refused(await get_home("user_OP-A", path), 403,
                   "More than one user is linked to this login. Ask an administrator to fix it.")


@pytest.mark.asyncio
async def test_later_sign_in_updates_name_and_squadron(world, clerk):
    clerk(httpx.Response(200, json={
        **CLERK_PROFILE, "public_metadata": {"service_no": "OP-A", "squadron_id": SQN_B},
    }))

    response = await get_home("user_OP-A")

    assert (response.status_code, response.json()) == (200, {
        "operator": {**OP_A, "name": "Jane Smith", "squadron_id": SQN_B},
        "winches": [{"id": 2, "registration": "W2", "status": "default"}],
    })


@pytest.mark.asyncio
@pytest.mark.parametrize(("reply", "status", "detail"), [
    pytest.param(httpx.ConnectError("down"), 503, "Clerk is unavailable", id="unreachable"),
    pytest.param(httpx.Response(404), 403, "Authenticated user was not found in Clerk", id="unknown-user"),
    pytest.param(httpx.Response(401), 503, "Clerk provisioning credentials were rejected", id="key-rejected"),
    pytest.param(httpx.Response(403), 503, "Clerk provisioning credentials were rejected", id="key-forbidden"),
    pytest.param(httpx.Response(500), 503, "Clerk rejected the provisioning request", id="clerk-error"),
    pytest.param(httpx.Response(200, text="<html>"), 503, "Clerk returned an invalid response", id="not-json"),
    pytest.param(
        httpx.Response(200, json={"first_name": "Jane"}), 403,
        "Clerk profile is missing first name, last name, operator, or squadron data", id="incomplete-profile",
    ),
    pytest.param(
        httpx.Response(200, json={
            **CLERK_PROFILE, "public_metadata": {"operator_sn": "OP-A/days/x", "squadron_id": SQN_A},
        }), 403,
        "Clerk profile is missing first name, last name, operator, or squadron data", id="impossible-number",
    ),
])
async def test_sign_in_fails_when_clerk_does(reply, status, detail, world, clerk):
    clerk(reply)

    response = await get_home()

    assert_refused(response, status, detail)
    assert "Retry-After" not in response.headers
    assert await count_users(world) == 3


@pytest.mark.asyncio
async def test_sign_in_fails_without_a_clerk_key(world, clerk, monkeypatch):
    monkeypatch.delenv("CLERK_SECRET_KEY")

    assert_refused(await get_home(), 503, "Clerk provisioning is not configured")


@pytest.mark.asyncio
@pytest.mark.parametrize(("subject", "metadata", "detail"), [
    pytest.param("new_user", {"operator_sn": "NEW-1", "squadron_id": SQN_MISSING},
                 "Operator's squadron is not configured", id="squadron-missing"),
    pytest.param("user_OP-A", {"operator_sn": "OP-A", "squadron_id": SQN_A.lower()},
                 "Operator's squadron is not configured", id="squadron-in-the-wrong-capitals"),
    pytest.param("new_user", {"operator_sn": "OP-A", "squadron_id": SQN_A},
                 "Operator service number is already linked to another identity", id="number-taken"),
    pytest.param("user_OP-A", {"operator_sn": "OP-A2", "squadron_id": SQN_A},
                 "Operator service number is already linked to another identity", id="changed-to-a-taken-number"),
    pytest.param("user_OP-A", {"operator_sn": "NEW-1", "squadron_id": SQN_A},
                 "Provider operator number does not match the linked identity", id="changed-to-a-free-number"),
])
async def test_sign_in_refuses_a_conflicting_profile(subject, metadata, detail, world, clerk):
    clerk(httpx.Response(200, json={**CLERK_PROFILE, "public_metadata": metadata}))

    assert_refused(await get_home(subject), 403, detail)
    assert await count_users(world) == 3


# --- Outages ---


def assert_outage(response: httpx.Response) -> None:
    assert_refused(response, 503, OUTAGE)
    assert response.headers["Retry-After"] == "5"


@pytest.fixture
def lose_the_database(monkeypatch):
    def lose() -> None:
        monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:1")
        unreachable = TransactionRunner(Repos, time_limit=0.5)
        app.dependency_overrides[get_transaction_runner] = lambda: unreachable

    return lose


@pytest.mark.asyncio
async def test_lost_database_gives_a_retryable_error(world, lose_the_database):
    await open_today(world)
    lose_the_database()

    assert_outage(await call("GET", "/winches/1/today"))
    assert_outage(await record_launch())


@pytest.mark.asyncio
async def test_signing_in_without_a_database_gives_a_retryable_error(clerk, lose_the_database):
    lose_the_database()

    assert_outage(await get_home())


@pytest.mark.asyncio
async def test_health_answers_without_the_database(lose_the_database):
    """Anyone can call it, so it must not use up database reads."""
    lose_the_database()

    healthy = await call("GET", "/health")

    assert (healthy.status_code, healthy.json()) == (200, {"status": "ok"})


# --- Firebase Hosting ---


@pytest.mark.asyncio
async def test_paths_work_with_and_without_api_in_front(world):
    """Firebase Hosting forwards /api/home as it is. Local development asks for /home."""
    for prefix in ("", "/api"):
        assert (await call("GET", f"{prefix}/health")).status_code == 200
        assert (await call("GET", f"{prefix}/winches/1/today")).status_code == 200
        assert_refused(await call("GET", f"{prefix}/winches/999/today"), 404, WINCH_NOT_FOUND)


@pytest.mark.asyncio
@pytest.mark.parametrize("prefix", ["", "/api"])
async def test_no_answer_may_be_cached(prefix, world, monkeypatch, lose_the_database):
    async def crash(*args):
        raise RuntimeError("a bug")

    answers = [
        await call("GET", f"{prefix}/health"),
        await call("GET", f"{prefix}/winches/1/today"),
        await call("GET", f"{prefix}/winches/999/today"),
        await call("GET", f"{prefix}/winches/not-a-number/today"),
        await call("GET", f"{prefix}/no-such-page"),
    ]
    with monkeypatch.context() as patched:
        patched.setattr(WinchRepository, "get", crash)
        answers.append(await call("GET", f"{prefix}/winches/1/today"))
    lose_the_database()
    answers.append(await call("GET", f"{prefix}/winches/1/today"))

    assert [answer.status_code for answer in answers] == [200, 200, 404, 422, 404, 500, 503]
    assert [answer.headers.get_list("cache-control") for answer in answers] == [["no-store"]] * len(answers)


# --- Every endpoint ---


def test_the_api_has_only_these_endpoints():
    endpoints = {
        f"{method} {route.path}" for route in app.routes if isinstance(route, APIRoute) for method in route.methods
    }

    assert endpoints == {
        "GET /home",
        "GET /people/{service_no:path}",
        "GET /winches/{winch_id}/today",
        "GET /winches/{winch_id}/export",
        "POST /winches/{winch_id}/inspection",
        "POST /winches/{winch_id}/sign-on",
        "POST /winches/{winch_id}/cable-check",
        "POST /winches/{winch_id}/finish",
        "POST /winches/{winch_id}/launches",
        "DELETE /winches/{winch_id}/launches/{launch_id}",
        "POST /winches/{winch_id}/remarks",
        "POST /winches/{winch_id}/repairs",
        "GET /winches/{winch_id}/repairs/{repair_id}",
        "DELETE /winches/{winch_id}/repairs/{repair_id}",
        "POST /winches/{winch_id}/repairs/{repair_id}/signatures",
        "GET /health",
        "POST /dev/reset-testvgs",
    }
