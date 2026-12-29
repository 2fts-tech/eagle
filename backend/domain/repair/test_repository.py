from dataclasses import replace
from datetime import date, datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from domain.day_log.entities import Step
from domain.repair.entities import Repair

DATE = date(2026, 6, 6)
NINE = datetime(2026, 6, 6, 9, 0, 0, tzinfo=timezone.utc)
TEN = NINE + timedelta(hours=1)
# The IDs run the other way to the order they were added in, because Firestore lists records by ID.
SIGNED = Repair(
    id="b", day=DATE, text="New rope", launch_id="launch-1", added_by="OP-1", added_at=NINE,
    worker=Step(service_no="OP-1", timestamp=NINE), supervisor=Step(service_no="OP-2", timestamp=TEN),
)
UNSIGNED = Repair(id="a", day=DATE, text="Shackle", launch_id=None, added_by="OP-2", added_at=TEN)


@pytest.fixture
def save(db, runner):
    async def save(*repairs: Repair, winch_id: int = 1) -> None:
        for repair in repairs:
            await runner.run(lambda repos: repos.repairs.save(winch_id, repair))

    return save


@pytest.fixture
def list_for_day(runner):
    return lambda winch_id, day: runner.read(lambda repos: repos.repairs.list_for_day(winch_id, day))


@pytest.mark.asyncio
async def test_a_repair_is_saved_under_its_winch_and_read_back_the_same(db, save, list_for_day):
    await save(SIGNED, UNSIGNED)

    assert (await db.document("winches/1/repairs/b").get()).to_dict() == {
        "day": "2026-06-06", "text": "New rope", "launch_id": "launch-1", "added_by": "OP-1", "added_at": NINE,
        "worker": {"service_no": "OP-1", "timestamp": NINE}, "supervisor": {"service_no": "OP-2", "timestamp": TEN},
    }
    assert (await db.document("winches/1/repairs/a").get()).to_dict() == {
        "day": "2026-06-06", "text": "Shackle", "launch_id": None, "added_by": "OP-2", "added_at": TEN,
    }, "a role is missing until it is signed"
    assert await list_for_day(1, DATE) == [SIGNED, UNSIGNED], "in the order they were added"


@pytest.mark.asyncio
async def test_one_repair_is_found_on_its_own_winch_only(runner, save):
    await save(SIGNED)

    async def get(winch_id: int, repair_id: str) -> Repair | None:
        return await runner.read(lambda repos: repos.repairs.get(winch_id, repair_id))

    assert await get(1, SIGNED.id) == SIGNED
    assert await get(2, SIGNED.id) is None
    assert await get(1, UNSIGNED.id) is None


@pytest.mark.asyncio
async def test_only_that_winchs_repairs_from_that_day_are_listed(save, list_for_day):
    await save(SIGNED, replace(SIGNED, id="yesterday", day=date(2026, 6, 5)))
    await save(replace(SIGNED, id="other-winch"), winch_id=2)

    assert await list_for_day(1, DATE) == [SIGNED]
    assert await list_for_day(3, DATE) == []


@pytest.mark.asyncio
async def test_saving_a_repair_again_replaces_it(save, list_for_day):
    signed = replace(UNSIGNED, worker=SIGNED.worker)

    await save(UNSIGNED, signed)

    assert await list_for_day(1, DATE) == [signed]


@pytest.mark.asyncio
async def test_deleting_a_repair_leaves_the_others(runner, save, list_for_day):
    await save(SIGNED, UNSIGNED)
    await save(SIGNED, winch_id=2)

    await runner.run(lambda repos: repos.repairs.delete(1, SIGNED.id))

    assert await list_for_day(1, DATE) == [UNSIGNED]
    assert await list_for_day(2, DATE) == [SIGNED]


@pytest.mark.asyncio
async def test_a_damaged_repair_is_an_error(db, save, list_for_day):
    await save(SIGNED)
    await db.document("winches/1/repairs/b").update({"worker": {"service_no": "OP-1"}})

    with pytest.raises(ValidationError):
        await list_for_day(1, DATE)
