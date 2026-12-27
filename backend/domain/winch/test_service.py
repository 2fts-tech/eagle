"""What each winch endpoint returns and refuses. No database needed."""
from datetime import date, datetime, timezone

import pytest

from core.errors import Forbidden, NotFound
from core.principal import Principal
from domain.day_log.entities import Day, Inspection, SignOn, Step
from domain.launch.entities import Launch
from domain.user.entities import User
from domain.winch.entities import Counters, Winch
from domain.winch.service import WinchService

SQN_A, SQN_B = "A VGS", "B VGS"
DAY = date(2026, 6, 6)
NOW = datetime(2026, 6, 6, 23, 30, 0, tzinfo=timezone.utc)  # already 7 June in the UK, but not in UTC
NINE = datetime(2026, 6, 6, 9, 0, 0, tzinfo=timezone.utc)
CALLER = Principal(subject="user", squadron_id=SQN_A, operator_sn="OP-A")

WINCH_1 = Winch(id=1, registration="W1", squadron_id=SQN_A, counters=Counters(left=7, right=None, hours=100.5))
WINCH_B = Winch(id=3, registration="W3", squadron_id=SQN_B)
SAVED = {
    "OP-A": User(service_no="OP-A", name="Jane Smith", squadron_id=SQN_A),
    "INSPECTOR": User(service_no="INSPECTOR", name="Ann Inspector", squadron_id=SQN_A),
    "CHECKER": User(service_no="CHECKER", name="Bob Checker", squadron_id=SQN_A),
    "MOVED": User(service_no="MOVED", name="Joe Moved", squadron_id=SQN_B),
}

READS = pytest.mark.parametrize("read", [
    lambda winches, winch_id: winches.export(CALLER, winch_id, DAY),
    lambda winches, winch_id: winches.today(CALLER, winch_id),
], ids=["export", "today"])


@pytest.fixture
def winches(repos, tx):
    repos.winches.get.side_effect = {winch.id: winch for winch in (WINCH_1, WINCH_B)}.get
    repos.users.get.side_effect = SAVED.get
    repos.users.list_by_service_no.side_effect = lambda numbers: [SAVED[sn] for sn in set(numbers) if sn in SAVED]
    return WinchService(tx, now=lambda: NOW)


BY_OP_A = {"service_no": "OP-A", "timestamp": NINE}
INSPECTION = Inspection(**BY_OP_A, hours=100.5)


def saved_day(repos, *, sign_ons: tuple[SignOn, ...] = (), launches: tuple[Launch, ...] = (), **steps: Step) -> None:
    day = Day(winch_id=1, date=DAY, squadron_id=SQN_A, brought_forward=Counters(left=5, right=6, hours=99.0),
              sign_ons=list(sign_ons), launches=list(launches), **steps)
    repos.days.get.side_effect = lambda winch_id, wanted: {(1, DAY): day}[winch_id, wanted]


async def assert_refused(call, error: type[Exception], message: str) -> None:
    with pytest.raises(error) as refused:
        await call
    assert str(refused.value) == message


@pytest.mark.asyncio
@READS
async def test_a_winch_the_caller_may_not_use_is_refused(read, winches):
    await assert_refused(read(winches, 99), NotFound, "Winch not found")
    await assert_refused(read(winches, WINCH_B.id), Forbidden, "Operator is not authorized for this winch")


@pytest.mark.asyncio
@READS
async def test_looking_at_a_winch_holds_up_nobody_who_is_saving(read, tx, winches):
    await read(winches, 1)

    assert tx.used == {"read"}


@pytest.mark.asyncio
async def test_export_names_people_still_in_the_winchs_squadron(repos, winches):
    steps = {
        "inspection": Inspection(service_no="INSPECTOR", timestamp=NINE, hours=100),
        "cable_check": Step(service_no="CHECKER", timestamp=NINE),
    }
    saved_day(repos, **steps, sign_ons=(SignOn(**BY_OP_A, trainee="MOVED"),), launches=tuple(
        Launch(id=driver, number=number, drum="right", launched_at=NINE, operator_sn=driver)
        for number, driver in enumerate(("OP-A", "GONE", "MOVED"), start=1)
    ))

    export = await winches.export(CALLER, 1, DAY)

    assert [launch.driver.name for launch in export.launches.right] == ["Jane Smith", "GONE", "MOVED"]
    assert (export.inspected_by.name, export.cable_checked_by.name) == ("Ann Inspector", "Bob Checker")
    assert (export.sign_ons[0].operator.name, export.sign_ons[0].trainee.name) == ("Jane Smith", "MOVED")
    assert export.brought_forward.model_dump() == {"left": 5, "right": 6}


@pytest.mark.asyncio
async def test_before_the_inspection_today_brings_the_winchs_counters_forward(repos, winches):
    today = await winches.today(CALLER, 1)

    assert (today.day, today.stage) == (DAY, "inspection")
    assert today.brought_forward.model_dump() == {"left": 7, "right": None, "hours": 100.5}
    repos.days.get.assert_awaited_once_with(1, DAY)


@pytest.mark.asyncio
async def test_after_the_inspection_what_was_brought_forward_is_fixed(repos, winches):
    saved_day(repos, inspection=INSPECTION)

    today = await winches.today(CALLER, 1)

    assert today.brought_forward.model_dump() == {"left": 5, "right": 6, "hours": 99.0}


@pytest.mark.asyncio
@pytest.mark.parametrize(("saved", "trainee"), [
    ("GONE", {"service_no": "GONE", "name": "GONE"}),
    ("MOVED", {"service_no": "MOVED", "name": "MOVED"}),
    ("", None),
    (None, None),
])
async def test_today_shows_whoever_was_saved_as_the_trainee(saved, trainee, repos, winches):
    saved_day(repos, inspection=INSPECTION, sign_ons=(SignOn(**BY_OP_A, trainee=saved),))

    today = await winches.today(CALLER, 1)

    assert today.stage == "launch"
    assert today.signed_on.model_dump() == {
        "operator": {"service_no": "OP-A", "name": "Jane Smith"}, "trainee": trainee,
    }
