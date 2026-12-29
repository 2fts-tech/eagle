"""When a remark can be added, and what is saved. No database needed."""
from datetime import date, datetime, timezone
from unittest.mock import Mock
from uuid import UUID

import pytest

from core.errors import Conflict, Forbidden, NotFound
from core.principal import Principal
from domain.day_log.entities import Day, Finish, Inspection
from domain.launch.entities import Launch
from domain.remark.entities import Remark
from domain.remark.schema import RemarkCreate
from domain.remark.service import RemarkService
from domain.user.entities import User
from domain.winch.entities import Counters, Winch

# Already the next day in the UK, but not in UTC.
NOW = datetime(2026, 6, 6, 23, 30, 0, tzinfo=timezone.utc)
DATE = date(2026, 6, 6)
CALLER = Principal(subject="user", squadron_id="A VGS", operator_sn="OP-A")
BY_OP_A = {"service_no": "OP-A", "timestamp": NOW}
LAUNCH = Launch(id="launch-1", number=1, drum="left", launched_at=NOW, operator_sn="OP-A")
ID = UUID("6f1c1f0e-4c1b-4a57-9d0e-0d5b8c1f2a3b")
GENERAL = RemarkCreate(id=ID, text="Windy", launch_id=None)


def saved_day(repos, **steps) -> None:
    day = Day(winch_id=1, date=DATE, squadron_id="A VGS", brought_forward=Counters(), sign_ons=[],
              launches=[LAUNCH], **steps)
    repos.days.get.side_effect = lambda winch_id, wanted: {(1, DATE): day}[winch_id, wanted]


@pytest.fixture
def remarks(repos, tx):
    """An inspected day with one launch."""
    repos.winches.get.side_effect = {
        1: Winch(id=1, registration="W1", squadron_id="A VGS"), 2: Winch(id=2, registration="W2", squadron_id="B VGS"),
    }.get
    repos.users.get.side_effect = {"OP-A": User(service_no="OP-A", name="Jane Smith", squadron_id="A VGS")}.get
    repos.remarks.get.return_value = None
    saved_day(repos, inspection=Inspection(**BY_OP_A, hours=1))
    return RemarkService(tx, now=lambda: NOW)


async def assert_refused(call, repos, error: type[Exception], message: str) -> None:
    with pytest.raises(error) as refused:
        await call
    assert str(refused.value) == message
    repos.remarks.save.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("launch_id", ["launch-1", None])
async def test_a_remark_is_saved_with_the_servers_day_and_time_and_who_added_it(launch_id, repos, remarks):
    remark = await remarks.add(CALLER, 1, RemarkCreate(id=ID, text=" Late release ", launch_id=launch_id))

    assert remark == Remark(
        id=str(ID), day=DATE, text="Late release", launch_id=launch_id, added_by="OP-A", added_at=NOW,
    )
    repos.remarks.save.assert_awaited_once_with(1, remark)


@pytest.mark.asyncio
async def test_a_remark_sent_again_is_answered_with_the_saved_one(repos, remarks):
    """Even after the finish, so the operator learns that it was saved. It cannot be used to change one."""
    saved = Remark(id=str(ID), day=DATE, text="Gusty", launch_id="launch-1", added_by="OP-B", added_at=NOW)
    repos.remarks.get.side_effect = lambda winch_id, remark_id: {(1, str(ID)): saved}[winch_id, remark_id]
    saved_day(repos, inspection=Inspection(**BY_OP_A, hours=1), finish_day=Finish(**BY_OP_A, hours=2))

    assert await remarks.add(CALLER, 1, GENERAL) == saved
    repos.remarks.save.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_remark_on_a_launch_that_is_not_in_the_day_is_refused(repos, remarks):
    await assert_refused(remarks.add(CALLER, 1, RemarkCreate(id=ID, text="Windy", launch_id="launch-2")), repos,
                         NotFound, "Launch not found")


@pytest.mark.asyncio
@pytest.mark.parametrize("launch_id", ["launch-1", None])
async def test_no_remark_can_be_added_once_the_day_is_finished(launch_id, repos, remarks):
    saved_day(repos, inspection=Inspection(**BY_OP_A, hours=1), finish_day=Finish(**BY_OP_A, hours=2))

    await assert_refused(remarks.add(CALLER, 1, RemarkCreate(id=ID, text="Windy", launch_id=launch_id)), repos,
                         Conflict, "The day has already been finished.")


@pytest.mark.asyncio
async def test_no_remark_can_be_added_before_the_inspection(repos, remarks):
    """Or a screen left open past midnight would save it to the wrong day."""
    repos.days.get.side_effect = None

    await assert_refused(remarks.add(CALLER, 1, GENERAL), repos, Conflict,
                         "Today's inspection has not been signed yet.")


@pytest.mark.asyncio
@pytest.mark.parametrize(("winch_id", "error", "message"), [
    (99, NotFound, "Winch not found"), (2, Forbidden, "Operator is not authorized for this winch"),
])
async def test_the_winch_is_checked_first(winch_id, error, message, repos, remarks):
    await assert_refused(remarks.add(CALLER, winch_id, GENERAL), repos, error, message)
    repos.remarks.get.assert_not_awaited()
    repos.days.get.assert_not_awaited()


@pytest.mark.asyncio
async def test_the_clock_is_read_after_the_winch(repos, tx, remarks):
    """So a remark that had to wait for someone else's save is dated after it."""
    calls = Mock()
    for name, repository in vars(repos).items():
        calls.attach_mock(repository, name)
    calls.clock.return_value = NOW

    await RemarkService(tx, now=calls.clock).add(CALLER, 1, GENERAL)

    assert [name for name, *_ in calls.mock_calls] == [
        "winches.get", "users.get", "remarks.get", "clock", "days.get", "remarks.save",
    ]
