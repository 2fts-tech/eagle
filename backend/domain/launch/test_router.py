from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient, Response

from conftest import count_launches, save_in_day, save_world
from main import app

SQN = "sqn3"
WINCH = 888


@pytest_asyncio.fixture
async def world(db):
    await save_world(db, {WINCH: SQN}, {"12345": SQN})
    return db


async def save_step(db, step: str, when: datetime | None = None) -> None:
    await save_in_day(db, when or datetime.now(timezone.utc), WINCH, SQN, **{step: {}})


async def create_launch() -> Response:
    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
        return await ac.post(
            f"/winches/{WINCH}/launches", json={"drum": "left", "is_burn": False, "driver_sn": "12345"}
        )


@pytest.mark.asyncio
@pytest.mark.parametrize("fails", ["domain.day_log.repository.DayRepository.add_launch",
                                   "domain.winch.repository.WinchRepository.save_counters"])
async def test_create_launch_rollback(fails, world):
    await save_step(world, "cable_check")

    with patch(fails, autospec=True, side_effect=Exception("Simulated DB Error")):
        response = await create_launch()

    assert response.status_code == 500
    assert await count_launches(world) == 0


@pytest.mark.asyncio
async def test_create_launch_success(world):
    await save_step(world, "cable_check")

    assert (await create_launch()).status_code == 201
    assert await count_launches(world) == 1


@pytest.mark.asyncio
async def test_create_launch_requires_cable_check(world):
    response = await create_launch()

    assert response.status_code == 400
    assert response.json()["detail"] == "A cable check must be signed before launches can be recorded."
    assert await count_launches(world) == 0


@pytest.mark.asyncio
async def test_create_launch_rejected_after_finish_day(world):
    await save_step(world, "cable_check")
    await save_step(world, "finish_day")

    response = await create_launch()

    assert response.status_code == 400
    assert response.json()["detail"] == "The day has already been finished; no further launches can be recorded."
    assert await count_launches(world) == 0


@pytest.mark.asyncio
async def test_create_launch_finish_day_from_different_day_does_not_block(world):
    await save_step(world, "finish_day", datetime.now(timezone.utc) - timedelta(days=1))
    await save_step(world, "cable_check")

    assert (await create_launch()).status_code == 201
