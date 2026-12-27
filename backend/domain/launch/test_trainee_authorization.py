"""Launches recorded under a trainee's service number (issue #146).

These tests sign in with a real Principal (bypass_authorization=False) so the
authorisation path in auth.py is exercised, unlike the conftest default.
"""
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from auth import Principal, get_current_principal
from conftest import count_launches, save_in_day, save_world
from main import app

SQN = "146 VGS"
WINCH = 1460
OTHER_WINCH = 1461
INSTRUCTOR = "INS-1"
OTHER_INSTRUCTOR = "INS-2"
TRAINEE = "TRN-1"
OTHER_TRAINEE = "TRN-2"


def _now() -> datetime:
    return datetime.now(timezone.utc)


@pytest.fixture
def signed_in_as_instructor():
    app.dependency_overrides[get_current_principal] = lambda: Principal(
        subject="user_instructor",
        squadron_id=SQN,
        operator_sn=INSTRUCTOR,
    )


@pytest_asyncio.fixture
async def seeded(db):
    people = (INSTRUCTOR, OTHER_INSTRUCTOR, TRAINEE, OTHER_TRAINEE)
    await save_world(db, {WINCH: SQN, OTHER_WINCH: SQN}, dict.fromkeys(people, SQN))
    now = _now()
    for winch_id, step in ((WINCH, "inspection"), (WINCH, "cable_check"), (OTHER_WINCH, "cable_check")):
        await save_in_day(db, now, winch_id, SQN, **{step: {"service_no": INSTRUCTOR}})
    return db


async def _sign_on(db, *, operator_sn=INSTRUCTOR, trainee=TRAINEE, winch_id=WINCH, timestamp=None):
    await save_in_day(db, timestamp or _now(), winch_id, SQN,
                      sign_on={"service_no": operator_sn, "trainee": trainee})


async def _launch(driver_sn: str, winch_id: int = WINCH):
    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
        return await ac.post(f"/winches/{winch_id}/launches", json={"drum": "left", "is_burn": False, "driver_sn": driver_sn})


@pytest.mark.asyncio
async def test_launch_under_own_service_number_is_recorded(seeded, signed_in_as_instructor):
    response = await _launch(INSTRUCTOR)

    assert response.status_code == 201
    assert response.json()["driver_sn"] == INSTRUCTOR


@pytest.mark.asyncio
async def test_launch_under_todays_trainee_is_recorded(seeded, signed_in_as_instructor):
    await _sign_on(seeded)

    response = await _launch(TRAINEE)

    assert response.status_code == 201
    assert response.json()["driver_sn"] == TRAINEE
    assert await count_launches(seeded) == 1


async def _replace_trainee(db, new_trainee):
    """Sign on with TRAINEE, then sign on again with `new_trainee` a moment later."""
    later = _now()
    await _sign_on(db, trainee=TRAINEE, timestamp=later - timedelta(microseconds=1))
    await _sign_on(db, trainee=new_trainee, timestamp=later)


@pytest.mark.asyncio
async def test_launch_under_replaced_trainee_is_forbidden(seeded, signed_in_as_instructor):
    await _replace_trainee(seeded, OTHER_TRAINEE)

    response = await _launch(TRAINEE)

    assert response.status_code == 403
    assert await count_launches(seeded) == 0


@pytest.mark.asyncio
async def test_launch_under_replacement_trainee_is_recorded(seeded, signed_in_as_instructor):
    await _replace_trainee(seeded, OTHER_TRAINEE)

    response = await _launch(OTHER_TRAINEE)

    assert response.status_code == 201


@pytest.mark.asyncio
async def test_launch_under_trainee_after_trainee_removed_is_forbidden(seeded, signed_in_as_instructor):
    await _replace_trainee(seeded, None)

    response = await _launch(TRAINEE)

    assert response.status_code == 403
    assert await count_launches(seeded) == 0


@pytest.mark.asyncio
async def test_trainee_replacement_takes_effect_within_the_same_timestamp(seeded, signed_in_as_instructor):
    # Two sign-ons in the same instant: the one recorded last wins.
    now = _now()
    await _sign_on(seeded, trainee=TRAINEE, timestamp=now)
    await _sign_on(seeded, trainee=OTHER_TRAINEE, timestamp=now)

    assert (await _launch(TRAINEE)).status_code == 403
    assert (await _launch(OTHER_TRAINEE)).status_code == 201


HANDED_OVER = "Another operator has signed on to this winch"


async def _hand_over_to_other_instructor(db):
    """I sign on with TRAINEE, then OTHER_INSTRUCTOR signs on to the same winch a moment later."""
    later = _now()
    await _sign_on(db, trainee=TRAINEE, timestamp=later - timedelta(microseconds=1))
    await _sign_on(db, operator_sn=OTHER_INSTRUCTOR, trainee=OTHER_TRAINEE, timestamp=later)


@pytest.mark.asyncio
async def test_launch_under_own_number_while_signed_on_is_recorded(seeded, signed_in_as_instructor):
    await _sign_on(seeded)

    response = await _launch(INSTRUCTOR)

    assert response.status_code == 201


@pytest.mark.asyncio
async def test_old_trainee_is_forbidden_after_another_operator_signs_on(seeded, signed_in_as_instructor):
    await _hand_over_to_other_instructor(seeded)

    response = await _launch(TRAINEE)

    assert response.status_code == 403
    assert response.json()["detail"] == HANDED_OVER
    assert await count_launches(seeded) == 0


@pytest.mark.asyncio
async def test_old_instructor_is_forbidden_after_another_operator_signs_on(seeded, signed_in_as_instructor):
    await _hand_over_to_other_instructor(seeded)

    response = await _launch(INSTRUCTOR)

    assert response.status_code == 403
    assert response.json()["detail"] == HANDED_OVER
    assert await count_launches(seeded) == 0


@pytest.mark.asyncio
async def test_signing_on_again_takes_the_winch_back(seeded, signed_in_as_instructor):
    await _hand_over_to_other_instructor(seeded)
    await _sign_on(seeded, trainee=TRAINEE, timestamp=_now() + timedelta(microseconds=1))

    assert (await _launch(INSTRUCTOR)).status_code == 201
    assert (await _launch(TRAINEE)).status_code == 201


@pytest.mark.asyncio
async def test_another_operator_signing_on_to_a_different_winch_does_not_block_me(seeded, signed_in_as_instructor):
    await _sign_on(seeded)
    await _sign_on(seeded, operator_sn=OTHER_INSTRUCTOR, trainee=OTHER_TRAINEE, winch_id=OTHER_WINCH)

    assert (await _launch(INSTRUCTOR)).status_code == 201
    assert (await _launch(TRAINEE)).status_code == 201


@pytest.mark.asyncio
async def test_launch_under_unrelated_operator_is_forbidden(seeded, signed_in_as_instructor):
    await _sign_on(seeded, trainee=TRAINEE)

    response = await _launch(OTHER_TRAINEE)

    assert response.status_code == 403
    assert response.json()["detail"] == "Operator does not match the authenticated user"
    assert await count_launches(seeded) == 0


@pytest.mark.asyncio
async def test_launch_under_trainee_from_yesterday_is_forbidden(seeded, signed_in_as_instructor):
    await _sign_on(seeded, timestamp=_now() - timedelta(days=1))

    response = await _launch(TRAINEE)

    assert response.status_code == 403
    assert await count_launches(seeded) == 0


@pytest.mark.asyncio
async def test_launch_under_trainee_from_another_winch_is_forbidden(seeded, signed_in_as_instructor):
    await _sign_on(seeded, winch_id=OTHER_WINCH)

    response = await _launch(TRAINEE, winch_id=WINCH)

    assert response.status_code == 403
    assert await count_launches(seeded) == 0


@pytest.mark.asyncio
async def test_launch_under_another_operators_trainee_is_forbidden(seeded, signed_in_as_instructor):
    await _sign_on(seeded, operator_sn=OTHER_INSTRUCTOR)

    response = await _launch(TRAINEE)

    assert response.status_code == 403
    assert await count_launches(seeded) == 0


@pytest.mark.asyncio
async def test_launch_under_unknown_service_number_is_not_found(seeded, signed_in_as_instructor):
    response = await _launch("NOBODY")

    assert response.status_code == 404
