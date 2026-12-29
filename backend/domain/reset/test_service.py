from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from unittest.mock import call

import pytest

from core.errors import Forbidden, NotFound
from core.principal import Principal
from domain.day_log.entities import Day, Finish
from domain.launch.entities import Launch
from domain.reset.service import ResetService
from domain.winch.entities import Counters, Winch

ADMIN = Principal(subject="admin", squadron_id="testvgs", operator_sn="ADMIN-1")
NOW = datetime(2026, 6, 6, 23, 30, 0, tzinfo=timezone.utc)
YESTERDAY = NOW - timedelta(days=1)


@pytest.fixture(autouse=True)
def one_admin(monkeypatch):
    monkeypatch.setenv("ADMIN_OPERATOR_SERVICE_NOS", "ADMIN-1")
    monkeypatch.setenv("ENVIRONMENT", "preview")


@pytest.fixture
def reset(repos, tx):
    repos.winches.get.side_effect = {
        winch_id: Winch(id=winch_id, registration=f"W{winch_id}", squadron_id="testvgs") for winch_id in (101, 102)
    }.get
    repos.days.list_dates.return_value = [date(2026, 6, 5), date(2026, 6, 6)]
    return ResetService(tx, now=lambda: NOW)


def assert_nothing_changed(repos) -> None:
    for write in (repos.days.delete, repos.remarks.delete, repos.repairs.delete, repos.days.create, repos.winches.save_counters):
        write.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_reset_leaves_yesterday_finished_and_nothing_else(db, runner):
    for winch_id in (101, 102, 103):
        await db.document(f"winches/{winch_id}").set({"registration": f"W{winch_id}", "squadron_id": "testvgs"})
        for day in ("2026-06-01", "2026-06-05", "2026-06-06"):
            await db.document(f"winches/{winch_id}/days/{day}").set({"old": True})
            await db.document(f"winches/{winch_id}/remarks/{day}").set({
                "day": day, "text": "PLF", "launch_id": None, "added_by": "OP-1", "added_at": NOW,
            })
            await db.document(f"winches/{winch_id}/repairs/{day}").set({
                "day": day, "text": "Rope", "launch_id": None, "added_by": "OP-1", "added_at": NOW,
            })
    reset = ResetService(runner, now=lambda: NOW)

    results = [await reset.reset(ADMIN) for _ in range(2)]

    assert results == [{"squadron_id": "testvgs", "winches_reset": 2, "finish_day": "2026-06-05",
                        "launches_created": 4}] * 2
    for winch_id, hours in ((101, 315.6), (102, 285.1)):
        assert await runner.read(lambda repos: repos.days.list_dates(winch_id)) == [YESTERDAY.date()]
        day = await runner.read(lambda repos: repos.days.get(winch_id, YESTERDAY.date()))
        # Both launches have the same time, so they can come back in either order.
        assert replace(day, launches=sorted(day.launches, key=lambda launch: launch.drum)) == Day(
            winch_id=winch_id, date=YESTERDAY.date(), squadron_id="testvgs",
            brought_forward=Counters(left=3155, right=3141, hours=None),
            sign_ons=[], finish_day=Finish(timestamp=YESTERDAY, service_no="ADMIN-1", hours=hours),
            launches=[
                Launch(id="left", number=3156, drum="left", launched_at=YESTERDAY, operator_sn="ADMIN-1"),
                Launch(id="right", number=3142, drum="right", launched_at=YESTERDAY, operator_sn="ADMIN-1"),
            ],
        )
        winch = await runner.read(lambda repos: repos.winches.get(winch_id))
        assert winch.counters == Counters(left=3156, right=3142, hours=hours)
    assert len(await runner.read(lambda repos: repos.days.list_dates(103))) == 3
    for kind in ("remarks", "repairs"):
        kept = [record async for record in db.collection_group(kind).stream()]
        assert [record.reference.parent.parent.id for record in kept] == ["103"] * 3


@pytest.mark.asyncio
@pytest.mark.parametrize("environment", ["local", "PREVIEW"])
async def test_a_reset_that_runs_twice_repeats_itself_exactly(environment, repos, tx, reset, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", environment)
    tx.times = 2  # a database that retries runs it all again

    await reset.reset(ADMIN)

    for write, calls in ((repos.days.create, 2), (repos.winches.save_counters, 2)):
        saved = write.await_args_list
        assert len(saved) == calls * 2
        assert saved[:calls] == saved[calls:]
    assert repos.days.delete.await_args_list == [
        call(winch_id, date(2026, 6, day)) for winch_id in (101, 102) for day in (5, 6)
    ] * 2


@pytest.mark.asyncio
@pytest.mark.parametrize("found", [None, Winch(id=102, registration="W102", squadron_id="A VGS")],
                         ids=["missing", "in-another-squadron"])
async def test_a_reset_needs_both_test_winches(found, repos, reset):
    repos.winches.get.side_effect = {
        101: Winch(id=101, registration="W101", squadron_id="testvgs"), 102: found,
    }.get

    with pytest.raises(NotFound, match="^Winch not found$"):
        await reset.reset(ADMIN)
    assert_nothing_changed(repos)


@pytest.mark.asyncio
@pytest.mark.parametrize("environment", ["production", "", None])
async def test_reset_is_unavailable_outside_development(environment, repos, reset, monkeypatch):
    if environment is None:
        monkeypatch.delenv("ENVIRONMENT", raising=False)
    else:
        monkeypatch.setenv("ENVIRONMENT", environment)

    with pytest.raises(NotFound, match="^Development reset is unavailable$"):
        await reset.reset(ADMIN)
    assert_nothing_changed(repos)


@pytest.mark.asyncio
@pytest.mark.parametrize("environment", ["local", "production"])
@pytest.mark.parametrize("operator_sn", ["OP-A", None])
async def test_only_an_admin_learns_whether_the_reset_is_available(environment, operator_sn, repos, reset, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", environment)
    caller = Principal(subject="user", squadron_id="testvgs", operator_sn=operator_sn, bypass_authorization=True)

    with pytest.raises(Forbidden, match="^Administrator access is required$"):
        await reset.reset(caller)
    assert_nothing_changed(repos)
