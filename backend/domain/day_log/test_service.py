"""What each step of a winch's day saves, corrects and refuses. No database needed."""
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from unittest.mock import Mock, call, create_autospec

import pytest

from core.errors import Conflict, Forbidden, NotFound, RuleViolation
from core.principal import Principal
from domain.day_log.entities import Day, Finish, Inspection, SignOn, Step
from domain.day_log.schema import FinishCreate, InspectionCreate, SignOnCreate
from domain.day_log.service import DayLogService
from domain.repair.entities import Repair
from domain.user.entities import User
from domain.winch.entities import Counters, Winch
from domain.winch.service import WinchService

SQN_A, SQN_B = "A VGS", "B VGS"
# Already the next day in the UK, but not in UTC.
NOW = datetime(2026, 6, 6, 23, 30, 0, tzinfo=timezone.utc)
DATE = date(2026, 6, 6)
CALLER = Principal(subject="user", squadron_id=SQN_A, operator_sn="OP-A")
COUNTERS = Counters(left=10, right=20, hours=99.0)

INSPECTION = InspectionCreate(left=10, right=20, hours=100.5)
STEPS = {
    "inspection": lambda day_logs, who, winch: day_logs.sign_inspection(who, winch, INSPECTION),
    "sign-on": lambda day_logs, who, winch: day_logs.sign_on(who, winch, SignOnCreate(trainee_sn="OP-A2")),
    "cable-check": lambda day_logs, who, winch: day_logs.sign_cable_check(who, winch),
    "finish": lambda day_logs, who, winch: day_logs.finish(who, winch, FinishCreate(hours=101)),
}


def user(service_no: str, squadron_id: str) -> User:
    return User(service_no=service_no, name=service_no, squadron_id=squadron_id)


BY_CALLER = {"service_no": "OP-A", "timestamp": NOW}
BY_ANOTHER = {"service_no": "OP-A2", "timestamp": NOW}


def so_far(repos, *steps: str, hours: float = 100.5) -> None:
    """Save these as today's steps, made by someone other than the caller. With none, the day does not exist."""
    taken = {
        "inspection": Inspection(**BY_ANOTHER, hours=hours),
        "sign_ons": [SignOn(**BY_ANOTHER)],
        "cable_check": Step(**BY_ANOTHER),
        "finish_day": Finish(**BY_ANOTHER, hours=200),
    }
    day = Day(**{
        "winch_id": 1, "date": DATE, "squadron_id": SQN_A, "brought_forward": COUNTERS, "launches": [], "sign_ons": [],
        **{step: taken[step] for step in steps},
    })
    repos.days.get.side_effect = lambda winch_id, wanted: {(1, DATE): day if steps else None}[winch_id, wanted]


def saved_winch(repos, counters: Counters = COUNTERS) -> None:
    repos.winches.get.side_effect = {
        1: Winch(id=1, registration="W1", squadron_id=SQN_A, counters=counters),
        2: Winch(id=2, registration="W2", squadron_id=SQN_B),
    }.get


@pytest.fixture
def winches():
    winches = create_autospec(WinchService, instance=True)
    winches.today.return_value = "today"
    return winches


@pytest.fixture
def day_logs(repos, tx, winches):
    """An inspected winch, whose drums were brought forward as INSPECTION says."""
    saved_winch(repos)
    so_far(repos, "inspection")
    repos.users.get.side_effect = {
        "OP-A": user("OP-A", SQN_A), "OP-A2": user("OP-A2", SQN_A), "OP-B": user("OP-B", SQN_B),
    }.get
    return DayLogService(tx, winches, now=lambda: NOW)


def step_writes(repos) -> list:
    return [repos.days.add_sign_on, repos.days.save_cable_check, repos.days.save_finish]


async def assert_refused(call, repos, error: type[Exception], message: str) -> None:
    with pytest.raises(error) as refused:
        await call
    assert str(refused.value) == message
    for write in (repos.days.create, *step_writes(repos), repos.winches.save_counters):
        write.assert_not_awaited()


# --- What is saved ---


@pytest.mark.asyncio
@pytest.mark.parametrize(("step", "write", "saved", "counters"), [
    ("sign-on", "add_sign_on", SignOn(**BY_CALLER, trainee="OP-A2"), None),
    ("cable-check", "save_cable_check", Step(**BY_CALLER), None),
    ("finish", "save_finish", Finish(**BY_CALLER, hours=101), replace(COUNTERS, hours=101)),
])
@pytest.mark.parametrize("times", [1, 2])
async def test_each_step_is_saved_under_the_caller(step, write, saved, counters, times, repos, tx, winches, day_logs):
    tx.times = times  # a database that retries runs it all again

    assert await STEPS[step](day_logs, CALLER, 1) == "today"

    assert getattr(repos.days, write).await_args_list == [call(1, DATE, saved)] * times
    assert sum(write.await_count for write in step_writes(repos)) == times
    assert repos.winches.save_counters.await_args_list == ([call(1, counters)] * times if counters else [])
    repos.days.create.assert_not_awaited()
    winches.today.assert_awaited_once_with(CALLER, 1)


@pytest.mark.asyncio
@pytest.mark.parametrize("times", [1, 2])
async def test_the_inspection_creates_the_day_and_sets_the_counters(times, repos, tx, winches, day_logs):
    tx.times = times
    so_far(repos)

    assert await day_logs.sign_inspection(CALLER, 1, INSPECTION) == "today"

    day = Day(winch_id=1, date=DATE, squadron_id=SQN_A, brought_forward=Counters(left=10, right=20, hours=99.0),
              inspection=Inspection(**BY_CALLER, hours=100.5), sign_ons=[], launches=[])
    assert repos.days.create.await_args_list == [call(day)] * times
    assert repos.winches.save_counters.await_args_list == [call(1, Counters(left=10, right=20, hours=100.5))] * times
    assert not any(write.await_count for write in step_writes(repos))
    winches.today.assert_awaited_once_with(CALLER, 1)


@pytest.mark.asyncio
@pytest.mark.parametrize("step", STEPS)
async def test_a_step_checks_the_winch_then_reads_the_clock_and_writes_last(step, repos, tx, winches, day_logs):
    """The database refuses a read after a write, and runs it all again if anything read here has changed."""
    if step == "inspection":
        so_far(repos)
    calls = Mock()
    for name, repository in vars(repos).items():
        calls.attach_mock(repository, name)
    calls.clock.return_value = NOW

    await STEPS[step](DayLogService(tx, winches, now=calls.clock), CALLER, 1)

    names = [name for name, *_ in calls.mock_calls]
    assert names[:4] == ["winches.get", "users.get", "clock", "days.get"]
    assert names.count("clock") == names.count("days.get") == 1
    writes = (
        "days.create", "days.add_sign_on", "days.save_cable_check", "days.save_finish", "winches.save_counters",
    )
    first_write = next(i for i, name in enumerate(names) if name in writes)
    assert set(names[first_write:]) <= set(writes)
    assert tx.used == {"run"}


@pytest.mark.asyncio
async def test_the_time_is_the_real_utc_time_unless_told_otherwise(repos, tx, winches, day_logs):
    repos.days.get.side_effect = None

    before = datetime.now(timezone.utc)
    await DayLogService(tx, winches).sign_inspection(CALLER, 1, INSPECTION)

    [day] = repos.days.create.await_args.args
    assert before <= day.inspection.timestamp <= datetime.now(timezone.utc)
    assert day.inspection.timestamp.utcoffset() == timedelta(0)
    assert day.date == day.inspection.timestamp.date()


@pytest.mark.asyncio
async def test_a_sign_on_can_be_repeated_and_needs_no_trainee(repos, day_logs):
    so_far(repos, "inspection", "sign_ons", "cable_check")

    await day_logs.sign_on(CALLER, 1, SignOnCreate(trainee_sn=None))

    repos.days.add_sign_on.assert_awaited_once_with(1, DATE, SignOn(**BY_CALLER, trainee=None))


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
@pytest.mark.parametrize(("steps", "message"), [
    pytest.param((), NO_INSPECTION, id="no-day"),
    pytest.param(("cable_check", "finish_day"), NO_INSPECTION, id="no-inspection"),
    pytest.param(("inspection", "cable_check", "finish_day"), FINISHED, id="finished"),
])
@pytest.mark.parametrize("take", [
    lambda day_logs: day_logs.sign_on(CALLER, 1, SignOnCreate(trainee_sn="GHOST")),
    lambda day_logs: day_logs.sign_cable_check(CALLER, 1),
    lambda day_logs: day_logs.finish(CALLER, 1, FinishCreate(hours=0)),
], ids=["sign-on", "cable-check", "finish"])
async def test_the_day_must_be_inspected_and_not_finished(take, steps, message, repos, day_logs):
    so_far(repos, *steps)

    await assert_refused(take(day_logs), repos, Conflict, message)


@pytest.mark.asyncio
async def test_a_second_cable_check_is_refused(repos, day_logs):
    so_far(repos, "inspection", "cable_check")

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
    (0.0, 0, "0"),
])
async def test_finish_hours_must_be_greater_than_the_inspections(inspected, finished, shown, repos, day_logs):
    so_far(repos, "inspection", hours=inspected)

    await assert_refused(day_logs.finish(CALLER, 1, FinishCreate(hours=finished)), repos,
                         RuleViolation, HOURS_TOO_LOW.format(shown))


@pytest.mark.asyncio
@pytest.mark.parametrize("signed", [{}, {"worker": Step(**BY_CALLER)}, {"supervisor": Step(**BY_CALLER)}],
                         ids=["neither", "worker-only", "supervisor-only"])
async def test_the_day_cannot_be_finished_while_a_repair_needs_a_signature(signed, repos, day_logs):
    new = {"day": DATE, "text": "Rope", "launch_id": None, "added_by": "OP-A", "added_at": NOW}
    done = Repair(id="done", **new, worker=Step(**BY_CALLER), supervisor=Step(**BY_ANOTHER))
    repairs = [done, Repair(id="waiting", **new, **signed)]
    repos.repairs.list_for_day.side_effect = lambda winch_id, day: {(1, DATE): repairs}[winch_id, day]

    await assert_refused(day_logs.finish(CALLER, 1, FinishCreate(hours=101)), repos, Conflict,
                         "Every repair must be signed by its worker and its supervisor, or deleted, first.")

    repairs.pop()
    assert await day_logs.finish(CALLER, 1, FinishCreate(hours=101)) == "today"


# --- Drum corrections ---


@pytest.mark.asyncio
@pytest.mark.parametrize(("saved", "left", "right", "corrected"), [
    pytest.param(COUNTERS, 10, 20, {}, id="both-match"),
    pytest.param(COUNTERS, 11, 20, {"left": 11}, id="left-differs"),
    pytest.param(COUNTERS, 10, 0, {"right": 0}, id="right-differs"),
    pytest.param(COUNTERS, 9, 21, {"left": 9, "right": 21}, id="both-differ"),
    pytest.param(Counters(), 0, 0, {"left": 0, "right": 0}, id="no-history"),
])
async def test_only_a_drum_that_differs_is_corrected(saved, left, right, corrected, repos, day_logs):
    saved_winch(repos, saved)
    so_far(repos)

    await day_logs.sign_inspection(CALLER, 1, InspectionCreate(left=left, right=right, hours=100.5))

    [day] = repos.days.create.await_args.args
    assert day.inspection == Inspection(**BY_CALLER, hours=100.5, corrected=corrected)
    assert day.brought_forward == Counters(left=left, right=right, hours=saved.hours)
    repos.winches.save_counters.assert_awaited_once_with(1, Counters(left=left, right=right, hours=100.5))


@pytest.mark.asyncio
async def test_the_day_is_saved_under_the_winchs_own_squadron(repos, day_logs):
    """Only a caller that bypasses the permission checks can be in another squadron."""
    so_far(repos)
    bypass = replace(CALLER, squadron_id=SQN_B, bypass_authorization=True)

    await day_logs.sign_inspection(bypass, 1, INSPECTION)

    [day] = repos.days.create.await_args.args
    assert day.squadron_id == SQN_A
