"""Who may create and delete launches (FR-024).

Each rule breaks one condition and checks the status, the message and that
nothing was saved. The rules come from the #142 test campaign. They go through
the API and look only at responses and records, so they hold however the code
behind the endpoints is arranged.

World: winch 1 belongs to squadron A. OP-A and OP-A2 are in A, OP-B is in B.
The caller is OP-A, signed in to squadron A, unless a rule says otherwise.
"""
from datetime import datetime, timezone

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from auth import Principal, get_current_principal
from conftest import count_launches, save_counters, save_in_day, save_world
from main import app

SQN_A = "A VGS"
SQN_B = "B VGS"
WINCH = 1
LAUNCH_ID = "launch-10"

WINCH_NOT_FOUND = "Winch not found"
WINCH_REFUSED = "Operator is not authorized for this winch"
OPERATOR_NOT_FOUND = "Operator not found"
OPERATOR_REFUSED = "Operator does not match the authenticated user"

ALLOWED = ("OP-A", SQN_A)

# (caller's operator number, caller's squadron), winch, driver, status, message
REFUSALS = [
    pytest.param(ALLOWED, 999, "OP-A", 404, WINCH_NOT_FOUND, id="winch-missing"),
    pytest.param(("GHOST", SQN_A), WINCH, "GHOST", 403, WINCH_REFUSED, id="caller-has-no-operator"),
    pytest.param(("OP-B", SQN_A), WINCH, "OP-B", 403, WINCH_REFUSED, id="caller-operator-in-other-squadron"),
    pytest.param(("OP-A", SQN_B), WINCH, "OP-A", 403, WINCH_REFUSED, id="caller-signed-in-to-other-squadron"),
    pytest.param(ALLOWED, WINCH, "GHOST", 404, OPERATOR_NOT_FOUND, id="driver-missing"),
    pytest.param(ALLOWED, WINCH, "OP-A2", 403, OPERATOR_REFUSED, id="driver-is-not-the-caller"),
    pytest.param(ALLOWED, WINCH, "OP-B", 403, OPERATOR_REFUSED, id="driver-in-other-squadron"),
]

LAUNCH = {"drum": "left", "driver_sn": "OP-A"}


@pytest_asyncio.fixture
async def world(db):
    now = datetime.now(timezone.utc)
    await save_world(db, {WINCH: SQN_A}, {"OP-A": SQN_A, "OP-A2": SQN_A, "OP-B": SQN_B})
    # Today's inspection and cable check, so requests get as far as the permission checks.
    for kind in ("inspection", "cable_check"):
        await save_in_day(db, now, WINCH, SQN_A, **{kind: {}})
    await save_in_day(db, now, WINCH, SQN_A, launch={"id": LAUNCH_ID, "number": 1})
    await save_counters(db, WINCH, left=1)
    return db


def _sign_in(operator_sn: str, squadron_id: str) -> None:
    principal = Principal(subject=f"user_{operator_sn}", squadron_id=squadron_id, operator_sn=operator_sn)
    app.dependency_overrides[get_current_principal] = lambda: principal


async def _request(method: str, path: str, **kwargs):
    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
        return await ac.request(method, path, **kwargs)


@pytest.mark.asyncio
async def test_permitted_caller_is_recorded(world):
    _sign_in(*ALLOWED)

    response = await _request("POST", f"/winches/{WINCH}/launches", json=LAUNCH)

    assert response.status_code == 201, response.text
    assert await count_launches(world) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize(("caller", "winch", "driver", "status", "detail"), REFUSALS)
async def test_launch_is_refused(caller, winch, driver, status, detail, world):
    _sign_in(*caller)

    response = await _request("POST", f"/winches/{winch}/launches", json={**LAUNCH, "driver_sn": driver})

    assert (response.status_code, response.json()) == (status, {"detail": detail})
    assert await count_launches(world) == 1


@pytest.mark.asyncio
async def test_permitted_caller_can_delete(world):
    _sign_in(*ALLOWED)

    response = await _request("DELETE", f"/winches/{WINCH}/launches/{LAUNCH_ID}")

    assert response.status_code == 204
    assert await count_launches(world) == 0


@pytest.mark.asyncio
@pytest.mark.parametrize(("caller", "winch", "status", "detail"), [
    pytest.param(ALLOWED, 999, 404, WINCH_NOT_FOUND, id="winch-missing"),
    pytest.param(("GHOST", SQN_A), WINCH, 403, WINCH_REFUSED, id="caller-has-no-operator"),
    pytest.param(("OP-B", SQN_A), WINCH, 403, WINCH_REFUSED, id="caller-operator-in-other-squadron"),
    pytest.param(("OP-A", SQN_B), WINCH, 403, WINCH_REFUSED, id="caller-signed-in-to-other-squadron"),
])
async def test_delete_is_refused(caller, winch, status, detail, world):
    _sign_in(*caller)

    response = await _request("DELETE", f"/winches/{winch}/launches/{LAUNCH_ID}")

    assert (response.status_code, response.json()) == (status, {"detail": detail})
    assert await count_launches(world) == 1
