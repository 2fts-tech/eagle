"""Who may record launches, how they are numbered, and what can be added to them. No database needed."""
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from itertools import count
from unittest.mock import Mock, call

import pytest

from core.errors import Conflict, Forbidden, NotFound, RuleViolation
from core.principal import Principal
from domain.day_log.entities import DayLog
from domain.launch.entities import Launch, NewLaunch, Repair
from domain.launch.schema import LaunchCreate, RemarkCreate, RepairCreate
from domain.launch.service import LaunchService
from domain.operator.entities import Operator
from domain.winch.entities import Winch

SQN_A, SQN_B = "A VGS", "B VGS"
# Already the next day in the UK, but not in UTC.
NOW = datetime(2026, 6, 6, 23, 30, 0, tzinfo=timezone.utc)
DAY = date(2026, 6, 6)
CALLER = Principal(subject="user", squadron_id=SQN_A, operator_sn="OP-A")

LAUNCH = LaunchCreate(drum="left", driver_sn="OP-A")
SAVED = Launch(launch_id=1, launch_number=8, squadron_id=SQN_A, winch_id=1, drum="left",
               timestamp=datetime(2026, 6, 6, 9, 0, 0), operator_sn="OP-A")
SAVED_B = replace(SAVED, launch_id=2, squadron_id=SQN_B, winch_id=2, operator_sn="OP-B")

WINCH_REFUSED = "Operator is not authorized for this winch"
FINISHED = "The day has already been finished; no further launches can be recorded."


def day_log(log_type: str, **changes) -> DayLog:
    log = DayLog(id=1, squadron_id=SQN_A, winch_id=1, type=log_type, timestamp=datetime(2026, 6, 6, 8, 0, 0),
                 operator_sn="OP-A", trainee=None, hours=None)
    return replace(log, **changes)


def operator(service_no: str, squadron_id: str) -> Operator:
    return Operator(service_no=service_no, name=service_no, squadron_id=squadron_id, qualification_level="operator")


@pytest.fixture
def launches(repos, tx):
    """A day on which launches are allowed."""
    saved_winches = {
        1: Winch(id=1, registration="W1", squadron_id=SQN_A), 2: Winch(id=2, registration="W2", squadron_id=SQN_B),
    }
    repos.winches.get.side_effect = repos.winches.lock.side_effect = saved_winches.get
    repos.operators.get.side_effect = {
        "OP-A": operator("OP-A", SQN_A), "OP-A2": operator("OP-A2", SQN_A), "OP-B": operator("OP-B", SQN_B),
    }.get
    repos.day_logs.list_for_day.return_value = [day_log("cable_check")]
    repos.launches.get.side_effect = {1: SAVED, 2: SAVED_B}.get
    ids = count(1)
    repos.launches.add.side_effect = lambda launch: Launch(launch_id=next(ids), **vars(launch))
    return LaunchService(tx, now=lambda: NOW)


async def assert_refused(call, error: type[Exception], message: str) -> None:
    with pytest.raises(error) as refused:
        await call
    assert str(refused.value) == message


# --- Recording a launch ---


@pytest.mark.asyncio
@pytest.mark.parametrize(("last", "number"), [(None, 1), (0, 1), (7, 8)])
async def test_a_launch_takes_the_next_number_for_its_drum(last, number, repos, launches):
    repos.launches.last_number.side_effect = lambda winch_id, drum: {(1, "left"): last, (1, "right"): 500}[winch_id, drum]

    launch = await launches.create_launch(CALLER, 1, LAUNCH)

    new = NewLaunch(launch_number=number, squadron_id=SQN_A, winch_id=1, drum="left", timestamp=NOW,
                    operator_sn="OP-A")
    assert launch == Launch(launch_id=1, **vars(new))
    repos.launches.add.assert_awaited_once_with(new)


@pytest.mark.asyncio
async def test_a_burn_has_no_number_and_does_not_look_one_up(repos, launches):
    launch = await launches.create_launch(CALLER, 1, LAUNCH.model_copy(update={"is_burn": True}))

    assert (launch.launch_number, launch.timestamp) == (None, NOW)
    repos.launches.last_number.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(("winch_id", "driver", "error", "message"), [
    pytest.param(99, "GHOST", NotFound, "Winch not found", id="winch-missing"),
    pytest.param(2, "GHOST", Forbidden, WINCH_REFUSED, id="winch-refused"),
    pytest.param(1, "GHOST", NotFound, "Operator not found", id="driver"),
    pytest.param(1, "OP-A", RuleViolation, FINISHED, id="day-finished"),
])
async def test_launch_refusals_run_in_order(winch_id, driver, error, message, repos, launches):
    repos.day_logs.list_for_day.return_value = [day_log("finish_day")]

    await assert_refused(launches.create_launch(CALLER, winch_id, LAUNCH.model_copy(update={"driver_sn": driver})),
                         error, message)

    repos.launches.add.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_launch_needs_a_cable_check(repos, launches):
    repos.day_logs.list_for_day.return_value = [day_log("di"), day_log("sign_on")]

    await assert_refused(launches.create_launch(CALLER, 1, LAUNCH), RuleViolation,
                         "A cable check must be signed before launches can be recorded.")
    repos.launches.add.assert_not_awaited()


@pytest.mark.asyncio
async def test_the_days_logs_are_read_once_for_the_utc_day(repos, launches):
    await launches.create_launch(CALLER, 1, LAUNCH)

    repos.day_logs.list_for_day.assert_awaited_once_with(1, DAY)


@pytest.mark.asyncio
async def test_the_winch_is_locked_before_anything_else(repos, tx, launches):
    """Otherwise a launch that waited for the lock would miss what it was waiting for, or have an old time."""
    calls = Mock()
    for name, repository in vars(repos).items():
        calls.attach_mock(repository, name)
    calls.clock.return_value = NOW

    await LaunchService(tx, now=calls.clock).create_launch(CALLER, 1, LAUNCH)

    assert calls.mock_calls[0] == call.winches.lock(1)
    assert calls.clock.call_count == 1


@pytest.mark.asyncio
async def test_the_time_is_the_real_utc_time_unless_told_otherwise(tx, launches):
    before = datetime.now(timezone.utc)
    launch = await LaunchService(tx).create_launch(CALLER, 1, LAUNCH)

    assert before <= launch.timestamp <= datetime.now(timezone.utc)
    assert launch.timestamp.utcoffset() == timedelta(0)


@pytest.mark.asyncio
async def test_nothing_is_recorded_once_someone_else_signs_on(repos, launches):
    repos.day_logs.list_for_day.return_value = [
        day_log("cable_check"), day_log("sign_on"), day_log("sign_on", id=2, operator_sn="OP-A2"),
    ]

    await assert_refused(launches.create_launch(CALLER, 1, LAUNCH), Forbidden, "Another operator has signed on to this winch")
    repos.launches.add.assert_not_awaited()


# --- Remarks and repairs ---

ROPE = Repair(text="rope", worker_sn="OP-A", supervisor_sn="OP-A2")


def remark(launches, winch_id: int = 1, launch_id: int = 1):
    return launches.add_remark(CALLER, winch_id, launch_id, RemarkCreate(text="late release"))


def repair(launches, winch_id: int = 1, launch_id: int = 1, **changes):
    return launches.add_repair(CALLER, winch_id, launch_id, RepairCreate(**{**vars(ROPE), **changes}))


@pytest.mark.asyncio
@pytest.mark.parametrize("before", [[], ["PLF"]])
async def test_a_remark_is_added_after_the_ones_already_there(before, repos, tx, launches):
    tx.times = 2  # a database that retries runs it all again
    launch = replace(SAVED, remarks=before, repairs=[ROPE])
    repos.launches.get.side_effect = {1: launch}.get

    assert await remark(launches) == replace(launch, remarks=[*before, "late release"])
    assert repos.launches.set_remarks.await_args_list == [call(1, [*before, "late release"])] * 2
    repos.launches.set_repairs.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_repair_is_added_after_the_ones_already_there(repos, tx, launches):
    tx.times = 2
    earlier = replace(ROPE, text="shackle")
    launch = replace(SAVED, remarks=["PLF"], repairs=[earlier])
    repos.launches.get.side_effect = {1: launch}.get

    assert await repair(launches) == replace(launch, repairs=[earlier, ROPE])
    assert repos.launches.set_repairs.await_args_list == [call(1, [earlier, ROPE])] * 2
    repos.launches.set_remarks.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("write", [remark, repair])
async def test_the_winch_is_locked_before_its_launch_is_read(write, repos, launches):
    """Otherwise two remarks sent at once would both add to the same list, and one would be lost."""
    calls = Mock()
    for name, repository in vars(repos).items():
        calls.attach_mock(repository, name)

    await write(launches)

    assert calls.mock_calls[0] == call.winches.lock(1)


@pytest.mark.asyncio
@pytest.mark.parametrize("write", [remark, repair])
async def test_a_launch_the_caller_may_not_add_to_is_refused(write, repos, launches):
    await assert_refused(write(launches, winch_id=99), NotFound, "Winch not found")
    await assert_refused(write(launches, winch_id=2, launch_id=2), Forbidden, WINCH_REFUSED)
    await assert_refused(write(launches, launch_id=99), NotFound, "Launch not found")
    await assert_refused(write(launches, launch_id=2), NotFound, "Launch not found")  # on another winch

    repos.launches.set_remarks.assert_not_awaited()
    repos.launches.set_repairs.assert_not_awaited()


SAME_PERSON = "A repair must be supervised by someone other than the worker."
NOT_IN_SQUADRON = "The worker and the supervisor must both be in this winch's squadron."


@pytest.mark.asyncio
async def test_service_numbers_typed_in_another_case_are_still_the_same_people(repos, launches):
    """MySQL ignores case when it looks someone up."""
    find = repos.operators.get.side_effect
    repos.operators.get.side_effect = lambda service_no: find(service_no.upper())

    await assert_refused(repair(launches, supervisor_sn="op-a"), RuleViolation, SAME_PERSON)

    assert (await repair(launches, supervisor_sn="op-a2")).repairs == [ROPE]


@pytest.mark.asyncio
@pytest.mark.parametrize(("changes", "error", "message"), [
    pytest.param({"launch_id": 99, "supervisor_sn": "OP-A"}, NotFound, "Launch not found", id="launch-missing"),
    pytest.param({"supervisor_sn": "OP-A"}, RuleViolation, SAME_PERSON, id="same-person"),
    pytest.param({"worker_sn": "OP-B"}, RuleViolation, NOT_IN_SQUADRON, id="worker-in-other-squadron"),
    pytest.param({"supervisor_sn": "OP-B"}, RuleViolation, NOT_IN_SQUADRON, id="supervisor-in-other-squadron"),
    pytest.param({"worker_sn": "GHOST"}, RuleViolation, NOT_IN_SQUADRON, id="worker-missing"),
    pytest.param({"supervisor_sn": "GHOST"}, RuleViolation, NOT_IN_SQUADRON, id="supervisor-missing"),
])
async def test_repair_refusals_run_in_order(changes, error, message, repos, launches):
    await assert_refused(repair(launches, **changes), error, message)

    repos.launches.set_repairs.assert_not_awaited()


# --- Undo ---

NOT_LATEST = "Only the latest launch on a drum can be undone, and this one no longer is."


def saved_today(repos, *launches: tuple[int, str]) -> None:
    """Today's launches as (ID, drum), in the order the repository returns them."""
    today = [replace(SAVED, launch_id=launch_id, drum=drum) for launch_id, drum in launches]
    repos.launches.list_for_day.side_effect = lambda winch_id, day: {(1, DAY): today}[winch_id, day]


@pytest.mark.asyncio
@pytest.mark.parametrize("launch_id", [5, 6])
async def test_the_latest_launch_on_each_drum_can_be_undone(launch_id, repos, tx, launches):
    tx.times = 2  # a database that retries runs it all again
    saved_today(repos, (3, "left"), (4, "right"), (5, "left"), (6, "right"))

    await launches.undo(CALLER, 1, launch_id)

    assert repos.launches.delete.await_args_list == [call(launch_id)] * 2


@pytest.mark.asyncio
@pytest.mark.parametrize("launch_id", [3, 99], ids=["older", "not-one-of-todays"])
async def test_any_other_launch_cannot_be_undone(launch_id, repos, launches):
    saved_today(repos, (3, "left"), (4, "right"), (5, "left"))

    await assert_refused(launches.undo(CALLER, 1, launch_id), Conflict, NOT_LATEST)

    repos.launches.delete.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(("winch_id", "error", "message"), [
    pytest.param(99, NotFound, "Winch not found", id="winch-missing"),
    pytest.param(2, Forbidden, WINCH_REFUSED, id="winch-refused"),
    pytest.param(1, Conflict, "The day has already been finished.", id="day-finished"),
])
async def test_undo_refusals_run_in_order(winch_id, error, message, repos, launches):
    repos.day_logs.list_for_day.return_value = [day_log("finish_day")]

    await assert_refused(launches.undo(CALLER, winch_id, 99), error, message)

    repos.launches.delete.assert_not_awaited()


@pytest.mark.asyncio
async def test_the_winch_is_locked_before_an_undo_looks_at_the_day(repos, tx, launches):
    """Otherwise a launch saved meanwhile would leave the undone one in the middle of the day."""
    saved_today(repos, (1, "left"))
    calls = Mock()
    for name, repository in vars(repos).items():
        calls.attach_mock(repository, name)
    calls.clock.return_value = NOW

    await LaunchService(tx, now=calls.clock).undo(CALLER, 1, 1)

    assert calls.mock_calls[0] == call.winches.lock(1)
    assert calls.clock.call_count == 1
