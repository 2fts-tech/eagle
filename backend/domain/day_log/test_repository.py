from copy import deepcopy
from dataclasses import asdict, replace
from datetime import date, datetime, timedelta, timezone

import pytest
from google.api_core.exceptions import AlreadyExists
from pydantic import ValidationError

from domain.day_log.entities import Day, Finish, Inspection, SignOn, Step
from domain.launch.entities import Launch
from domain.winch.entities import Counters

DATE = date(2026, 6, 6)
PATH = "winches/1/days/2026-06-06"
NINE = datetime(2026, 6, 6, 9, 0, 0, tzinfo=timezone.utc)
JUST_AFTER = NINE + timedelta(microseconds=1)

INSPECTION = Inspection(service_no="OP-1", timestamp=NINE, hours=100.5, corrected={"left": 7})
SIGN_ON = SignOn(service_no="OP-1", timestamp=NINE, trainee="OP-2")
# Firestore does not keep the order of a map, so the IDs run the other way to the order they were saved in.
FIRST = Launch(id="9b", number=8, drum="left", launched_at=NINE, operator_sn="OP-1")
BURN = Launch(id="1.a", number=None, drum="right", launched_at=JUST_AFTER, operator_sn="OP-2")
DAY = Day(
    winch_id=1, date=DATE, squadron_id="123 VGS", brought_forward=Counters(left=7, right=None, hours=99.0),
    inspection=INSPECTION, sign_ons=[SIGN_ON], launches=[FIRST, BURN],
)


async def saved(db, path: str = PATH) -> dict | None:
    return (await db.document(path).get()).to_dict()


@pytest.fixture
def create(db, runner):
    async def create(day: Day = DAY) -> None:
        await runner.run(lambda repos: repos.days.create(day))

    return create


@pytest.mark.asyncio
async def test_a_day_is_saved_under_its_winch_and_read_back_the_same(db, runner, create):
    await create()

    assert await saved(db) == {
        "squadron_id": "123 VGS",
        "brought_forward": {"left": 7, "right": None, "hours": 99.0},
        "inspection": {"service_no": "OP-1", "timestamp": NINE, "hours": 100.5, "corrected": {"left": 7}},
        "sign_ons": [{"service_no": "OP-1", "timestamp": NINE, "trainee": "OP-2"}],
        "launches": {
            "9b": {"number": 8, "drum": "left", "launched_at": NINE, "operator_sn": "OP-1"},
            "1.a": {"number": None, "drum": "right", "launched_at": JUST_AFTER, "operator_sn": "OP-2"},
        },
    }
    assert await runner.read(lambda repos: repos.days.get(1, DATE)) == DAY


@pytest.mark.asyncio
async def test_what_has_not_happened_is_not_saved(db, runner, create):
    day = replace(DAY, inspection=replace(INSPECTION, corrected={}))
    await create(day)

    record = await saved(db)
    assert set(record) == {"squadron_id", "brought_forward", "inspection", "sign_ons", "launches"}
    assert set(record["inspection"]) == {"service_no", "timestamp", "hours"}
    assert await runner.read(lambda repos: repos.days.get(1, DATE)) == day


@pytest.mark.asyncio
async def test_a_day_that_does_not_exist_is_nothing(db, runner, create):
    await create()

    assert await runner.read(lambda repos: repos.days.get(1, date(2026, 6, 7))) is None
    assert await runner.read(lambda repos: repos.days.get(2, DATE)) is None


@pytest.mark.asyncio
async def test_a_day_is_never_created_twice(db, create):
    await create()
    before = await saved(db)

    with pytest.raises(AlreadyExists):
        await create(replace(DAY, launches=[]))
    assert await saved(db) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("damage", [
    {"sign_ons": None}, {"brought_forward": {"left": "many"}}, {"finish_day": {"service_no": "OP-1", "timestamp": NINE}},
    {"inspection.corrected": {"middle": 1}},
    {"launches": {"9b": {"drum": "left", "launched_at": NINE, "operator_sn": "OP-1"}}},
], ids=["no-sign-ons", "wrong-type", "finish-without-hours", "unknown-drum", "launch-without-a-number"])
async def test_a_damaged_day_is_an_error(damage, db, runner, create):
    await create()
    await db.document(PATH).update(damage)

    with pytest.raises(ValidationError):
        await runner.read(lambda repos: repos.days.get(1, DATE))


@pytest.mark.asyncio
async def test_list_for_winches_returns_the_days_that_exist(db, runner, create):
    await create()
    await create(replace(DAY, winch_id=3))
    await create(replace(DAY, winch_id=4))
    await create(replace(DAY, winch_id=2, date=date(2026, 6, 5)))

    days = await runner.read(lambda repos: repos.days.list_for_winches([1, 2, 3], DATE))

    assert sorted(days, key=lambda day: day.winch_id) == [DAY, replace(DAY, winch_id=3)]
    assert await runner.read(lambda repos: repos.days.list_for_winches([], DATE)) == []


CABLE_CHECK = Step(service_no="OP-2", timestamp=NINE)
FINISH = Finish(service_no="OP-2", timestamp=NINE, hours=101.0)


@pytest.mark.asyncio
@pytest.mark.parametrize(("save", "changed"), [
    (lambda days: days.add_sign_on(1, DATE, replace(SIGN_ON, trainee=None)),
     {"sign_ons": [asdict(SIGN_ON), {**asdict(SIGN_ON), "trainee": None}]}),
    (lambda days: days.save_cable_check(1, DATE, CABLE_CHECK), {"cable_check": asdict(CABLE_CHECK)}),
    (lambda days: days.save_finish(1, DATE, FINISH), {"finish_day": asdict(FINISH)}),
], ids=["sign-on", "cable-check", "finish"])
async def test_saving_a_step_leaves_everything_else_alone(save, changed, db, runner, create):
    await create()
    await db.document(PATH).update({"added_later": 1})
    before = await saved(db)

    await runner.run(lambda repos: save(repos.days))

    assert await saved(db) == {**before, **changed}


@pytest.mark.asyncio
async def test_adding_and_deleting_a_launch_leaves_everything_else_alone(db, runner, create):
    await create()
    await db.document(PATH).update({"added_later": 1})
    before = deepcopy(await saved(db))
    launch = replace(FIRST, id="0`c.d", number=9)

    await runner.run(lambda repos: repos.days.add_launch(1, DATE, launch))

    after = await saved(db)
    assert after["launches"].pop("0`c.d") == {
        "number": 9, "drum": "left", "launched_at": NINE, "operator_sn": "OP-1",
    }
    assert after == before

    await runner.run(lambda repos: repos.days.delete_launch(1, DATE, "0`c.d"))
    assert await saved(db) == before


@pytest.mark.asyncio
async def test_list_dates_and_delete_stay_within_one_winch(db, runner, create):
    for winch_id, day in ((1, 6), (1, 5), (2, 6)):
        await create(replace(DAY, winch_id=winch_id, date=date(2026, 6, day)))

    assert await runner.read(lambda repos: repos.days.list_dates(1)) == [date(2026, 6, 5), DATE]

    await runner.run(lambda repos: repos.days.delete(1, DATE))
    assert await saved(db) is None
    assert await saved(db, "winches/1/days/2026-06-05") and await saved(db, "winches/2/days/2026-06-06")
