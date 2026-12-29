from dataclasses import replace
from datetime import date, datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from domain.remark.entities import Remark

DATE = date(2026, 6, 6)
NINE = datetime(2026, 6, 6, 9, 0, 0, tzinfo=timezone.utc)
# The IDs run the other way to the order they were added in, because Firestore lists records by ID.
LINKED = Remark(id="b", day=DATE, text="Late release", launch_id="launch-1", added_by="OP-1", added_at=NINE)
GENERAL = Remark(id="a", day=DATE, text="Windy", launch_id=None, added_by="OP-2", added_at=NINE + timedelta(minutes=1))


@pytest.fixture
def save(db, runner):
    async def save(*remarks: Remark, winch_id: int = 1) -> None:
        for remark in remarks:
            await runner.run(lambda repos: repos.remarks.save(winch_id, remark))

    return save


@pytest.fixture
def list_for_day(runner):
    return lambda winch_id, day: runner.read(lambda repos: repos.remarks.list_for_day(winch_id, day))


@pytest.mark.asyncio
async def test_a_remark_is_saved_under_its_winch_and_read_back_the_same(db, save, list_for_day):
    await save(LINKED, GENERAL)

    assert (await db.document("winches/1/remarks/b").get()).to_dict() == {
        "day": "2026-06-06", "text": "Late release", "launch_id": "launch-1", "added_by": "OP-1", "added_at": NINE,
    }
    assert (await db.document("winches/1/remarks/a").get()).to_dict()["launch_id"] is None
    assert await list_for_day(1, DATE) == [LINKED, GENERAL], "in the order they were added"


@pytest.mark.asyncio
async def test_one_remark_is_found_on_its_own_winch_only(runner, save):
    await save(LINKED)

    async def get(winch_id: int, remark_id: str) -> Remark | None:
        return await runner.read(lambda repos: repos.remarks.get(winch_id, remark_id))

    assert await get(1, LINKED.id) == LINKED
    assert await get(2, LINKED.id) is None
    assert await get(1, GENERAL.id) is None


@pytest.mark.asyncio
async def test_only_that_winchs_remarks_from_that_day_are_listed(save, list_for_day):
    await save(LINKED, replace(LINKED, id="yesterday", day=date(2026, 6, 5)))
    await save(replace(LINKED, id="other-winch"), winch_id=2)

    assert await list_for_day(1, DATE) == [LINKED]
    assert await list_for_day(3, DATE) == []


@pytest.mark.asyncio
async def test_saving_a_remark_again_does_not_make_a_second_one(save, list_for_day):
    await save(LINKED, LINKED)

    assert await list_for_day(1, DATE) == [LINKED]


@pytest.mark.asyncio
async def test_deleting_a_remark_leaves_the_others(runner, save, list_for_day):
    await save(LINKED, GENERAL)
    await save(LINKED, winch_id=2)

    await runner.run(lambda repos: repos.remarks.delete(1, LINKED.id))

    assert await list_for_day(1, DATE) == [GENERAL]
    assert await list_for_day(2, DATE) == [LINKED]


@pytest.mark.asyncio
async def test_a_damaged_remark_is_an_error(db, save, list_for_day):
    await save(LINKED)
    await db.document("winches/1/remarks/b").update({"text": None})

    with pytest.raises(ValidationError):
        await list_for_day(1, DATE)
