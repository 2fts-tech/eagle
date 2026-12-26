"""What each step of a winch's day saves, corrects and refuses. No database needed."""
from dataclasses import asdict, replace
from datetime import date, datetime, timedelta, timezone
from unittest.mock import Mock, call, create_autospec

import pytest

from core.errors import Conflict, Forbidden, NotFound, RuleViolation
from core.principal import Principal
from domain.day_log.entities import DayLog, NewDayLog
from domain.day_log.schema import FinishCreate, InspectionCreate, SignOnCreate
from domain.day_log.service import DayLogService
from domain.launch.entities import NewLaunch
from domain.operator.entities import Operator
from domain.winch.entities import Winch
from domain.winch.service import WinchService

SQN_A, SQN_B = "A VGS", "B VGS"
# Already the next day in the UK, but not in UTC.
NOW = datetime(2026, 6, 6, 23, 30, 0, tzinfo=timezone.utc)
DAY = date(2026, 6, 6)
CALLER = Principal(subject="user", squadron_id=SQN_A, operator_sn="OP-A")

INSPECTION = InspectionCreate(left=10, right=20, hours=100.5)
STEPS = {
    "inspection": lambda day_logs, who, winch: day_logs.sign_inspection(who, winch, INSPECTION),
    "sign-on": lambda day_logs, who, winch: day_logs.sign_on(who, winch, SignOnCreate(trainee_sn="OP-A2")),
    "cable-check": lambda day_logs, who, winch: day_logs.sign_cable_check(who, winch),
    "finish": lambda day_logs, who, winch: day_logs.finish(who, winch, FinishCreate(hours=101)),
}


def operator(service_no: str, squadron_id: str) -> Operator:
    return Operator(service_no=service_no, name=service_no, squadron_id=squadron_id, qualification_level="operator")


def so_far(*types: str, hours: float | None = 100.5) -> list[DayLog]:
    """Today's logs, made by someone other than the caller."""
    return [
        DayLog(id=i, squadron_id=SQN_A, winch_id=1, type=log_type, timestamp=datetime(2026, 6, 6, 8, i, 0),
               operator_sn="OP-A2", trainee=None, hours=hours if log_type == "di" else None)
        for i, log_type in enumerate(types)
    ]


@pytest.fixture
def winches():
    winches = create_autospec(WinchService, instance=True)
    winches.today.return_value = "today"
    return winches


@pytest.fixture
def day_logs(repos, tx, winches):
    """An inspected winch, whose drums were brought forward as INSPECTION says."""
    repos.winches.lock.side_effect = {
        1: Winch(id=1, registration="W1", squadron_id=SQN_A), 2: Winch(id=2, registration="W2", squadron_id=SQN_B),
    }.get
    repos.operators.get.side_effect = {
        "OP-A": operator("OP-A", SQN_A), "OP-A2": operator("OP-A2", SQN_A), "OP-B": operator("OP-B", SQN_B),
    }.get
    repos.day_logs.list_for_day.side_effect = lambda winch_id, day: {(1, DAY): so_far("di")}[winch_id, day]
    repos.launches.last_number_before.side_effect = lambda winch_id, drum, day: {
        (1, "left", DAY): 10, (1, "right", DAY): 20,
    }[winch_id, drum, day]
    repos.day_logs.add.side_effect = lambda log: DayLog(id=9, **asdict(log))
    return DayLogService(tx, winches, now=lambda: NOW)


async def assert_refused(call, repos, error: type[Exception], message: str) -> None:
    with pytest.raises(error) as refused:
        await call
    assert str(refused.value) == message
    repos.day_logs.add.assert_not_awaited()
    repos.launches.add.assert_not_awaited()


# --- What is saved ---


@pytest.mark.asyncio
@pytest.mark.parametrize(("step", "logs", "saved"), [
    ("inspection", [], {"type": "di", "hours": 100.5}),
    ("sign-on", so_far("di"), {"type": "sign_on", "trainee": "OP-A2"}),
    ("cable-check", so_far("di"), {"type": "cable_check"}),
    ("finish", so_far("di"), {"type": "finish_day", "hours": 101}),
])
@pytest.mark.parametrize("times", [1, 2])
async def test_each_step_is_saved_under_the_caller(step, logs, saved, times, repos, tx, winches, day_logs):
    tx.times = times  # a database that retries runs it all again
    repos.day_logs.list_for_day.side_effect = None
    repos.day_logs.list_for_day.return_value = logs

    assert await STEPS[step](day_logs, CALLER, 1) == "today"

    log = NewDayLog(**{
        "squadron_id": SQN_A, "winch_id": 1, "timestamp": NOW, "operator_sn": "OP-A", "trainee": None, "hours": None,
        **saved,
    })
    assert repos.day_logs.add.await_args_list == [call(log)] * times
    repos.day_logs.list_for_day.assert_awaited_with(1, DAY)
    winches.today.assert_awaited_once_with(CALLER, 1)


@pytest.mark.asyncio
@pytest.mark.parametrize("step", STEPS)
async def test_the_winch_is_locked_before_anything_else(step, repos, tx, winches, day_logs):
    """Otherwise two people signing at once would both see that nothing is signed yet."""
    calls = Mock()
    for name, repository in vars(repos).items():
        calls.attach_mock(repository, name)
    calls.clock.return_value = NOW
    if step == "inspection":
        repos.day_logs.list_for_day.side_effect = None

    await STEPS[step](DayLogService(tx, winches, now=calls.clock), CALLER, 1)

    assert calls.mock_calls[0] == call.winches.lock(1)
    assert calls.clock.call_count == 1


@pytest.mark.asyncio
async def test_the_time_is_the_real_utc_time_unless_told_otherwise(repos, tx, winches, day_logs):
    repos.day_logs.list_for_day.side_effect = repos.launches.last_number_before.side_effect = None

    before = datetime.now(timezone.utc)
    await DayLogService(tx, winches).sign_inspection(CALLER, 1, INSPECTION)

    [saved] = repos.day_logs.add.await_args.args
    assert before <= saved.timestamp <= datetime.now(timezone.utc)
    assert saved.timestamp.utcoffset() == timedelta(0)


@pytest.mark.asyncio
async def test_a_sign_on_can_be_repeated_and_needs_no_trainee(repos, day_logs):
    repos.day_logs.list_for_day.side_effect = None
    repos.day_logs.list_for_day.return_value = so_far("di", "sign_on", "cable_check", "sign_on")

    await day_logs.sign_on(CALLER, 1, SignOnCreate(trainee_sn=None))

    [saved] = repos.day_logs.add.await_args.args
    assert (saved.type, saved.trainee) == ("sign_on", None)


# --- What is refused ---

NO_INSPECTION = "Today's inspection has not been signed yet."
FINISHED = "The day has already been finished."
BAD_TRAINEE = "The trainee must be another operator in this winch's squadron."
HOURS_TOO_LOW = "Finish hours must be greater than the inspection's {}."


@pytest.mark.asyncio
@pytest.mark.parametrize("step", STEPS)
async def test_a_winch_the_caller_may_not_use_is_refused(step, repos, day_logs):
    await assert_refused(STEPS[step](day_logs, CALLER, 99), repos, NotFound, "Winch not found")
    await assert_refused(STEPS[step](day_logs, CALLER, 2), repos, Forbidden, "Operator is not authorized for this winch")


@pytest.mark.asyncio
async def test_a_second_inspection_is_refused(repos, day_logs):
    await assert_refused(day_logs.sign_inspection(CALLER, 1, INSPECTION), repos, Conflict,
                         "The inspection has already been signed today.")


@pytest.mark.asyncio
@pytest.mark.parametrize(("logs", "message"), [
    pytest.param(("cable_check", "finish_day"), NO_INSPECTION, id="no-inspection"),
    pytest.param(("di", "cable_check", "finish_day"), FINISHED, id="finished"),
])
@pytest.mark.parametrize("take", [
    lambda day_logs: day_logs.sign_on(CALLER, 1, SignOnCreate(trainee_sn="GHOST")),
    lambda day_logs: day_logs.sign_cable_check(CALLER, 1),
    lambda day_logs: day_logs.finish(CALLER, 1, FinishCreate(hours=0)),
], ids=["sign-on", "cable-check", "finish"])
async def test_the_day_must_be_inspected_and_not_finished(take, logs, message, repos, day_logs):
    repos.day_logs.list_for_day.side_effect = None
    repos.day_logs.list_for_day.return_value = so_far(*logs)

    await assert_refused(take(day_logs), repos, Conflict, message)


@pytest.mark.asyncio
async def test_a_second_cable_check_is_refused(repos, day_logs):
    repos.day_logs.list_for_day.side_effect = None
    repos.day_logs.list_for_day.return_value = so_far("di", "cable_check")

    await assert_refused(day_logs.sign_cable_check(CALLER, 1), repos, Conflict,
                         "The cable check has already been signed today.")


@pytest.mark.asyncio
@pytest.mark.parametrize("trainee", ["GHOST", "OP-B", "OP-A", ""], ids=["missing", "other-squadron", "caller", "blank"])
async def test_the_trainee_must_be_someone_else_in_the_squadron(trainee, repos, day_logs):
    await assert_refused(day_logs.sign_on(CALLER, 1, SignOnCreate(trainee_sn=trainee)), repos,
                         RuleViolation, BAD_TRAINEE)


@pytest.mark.asyncio
@pytest.mark.parametrize(("inspected", "finished", "shown"), [
    (100.5, 100.5, "100.5"), (100.5, 99, "100.5"), (100.0, 100, "100"),
    (None, 0, "0"),  # saved without hours by an older version
])
async def test_finish_hours_must_be_greater_than_the_inspections(inspected, finished, shown, repos, day_logs):
    repos.day_logs.list_for_day.side_effect = None
    repos.day_logs.list_for_day.return_value = so_far("di", hours=inspected)

    await assert_refused(day_logs.finish(CALLER, 1, FinishCreate(hours=finished)), repos,
                         RuleViolation, HOURS_TOO_LOW.format(shown))


# --- Drum corrections ---


def correction(drum: str, number: int) -> NewLaunch:
    return NewLaunch(launch_number=number, squadron_id=SQN_A, winch_id=1, drum=drum,
                     timestamp=datetime(2026, 6, 5, 23, 59, 59), operator_sn="OP-A", remarks=["corrected brought forward"])


@pytest.mark.asyncio
@pytest.mark.parametrize(("left", "right", "saved"), [
    pytest.param(10, 20, [], id="both-match"),
    pytest.param(11, 20, [correction("left", 11)], id="left-differs"),
    pytest.param(10, 0, [correction("right", 0)], id="right-differs"),
    pytest.param(9, 21, [correction("left", 9), correction("right", 21)], id="both-differ"),
    pytest.param(None, None, [correction("left", 0), correction("right", 0)], id="no-history"),
])
async def test_only_a_drum_that_differs_is_corrected(left, right, saved, repos, day_logs):
    """A correction is dated just before today, so it counts as brought forward and not as a launch today."""
    repos.day_logs.list_for_day.side_effect = None
    if left is None:
        repos.launches.last_number_before.side_effect = None
        left = right = 0

    await day_logs.sign_inspection(CALLER, 1, InspectionCreate(left=left, right=right, hours=100.5))

    assert repos.launches.add.await_args_list == [call(launch) for launch in saved]
    assert repos.day_logs.add.await_count == 1


@pytest.mark.asyncio
async def test_the_brought_forward_numbers_are_read_before_anything_is_saved(repos, day_logs):
    repos.day_logs.list_for_day.side_effect = None
    calls = Mock()
    for name, repository in vars(repos).items():
        calls.attach_mock(repository, name)

    await day_logs.sign_inspection(CALLER, 1, InspectionCreate(left=1, right=2, hours=100.5))

    names = [name for name, _, _ in calls.mock_calls]
    first_write = min(names.index("day_logs.add"), names.index("launches.add"))
    assert all(name.endswith(".add") for name in names[first_write:])


@pytest.mark.asyncio
async def test_everything_is_saved_under_the_winchs_own_squadron(repos, day_logs):
    """Only a caller that bypasses the permission checks can be in another squadron."""
    repos.day_logs.list_for_day.side_effect = None
    bypass = replace(CALLER, squadron_id=SQN_B, bypass_authorization=True)

    await day_logs.sign_inspection(bypass, 1, InspectionCreate(left=1, right=2, hours=100.5))

    saved = repos.day_logs.add.await_args_list + repos.launches.add.await_args_list
    assert [args.args[0].squadron_id for args in saved] == [SQN_A] * 3
