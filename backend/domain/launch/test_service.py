"""Who may record launches, how they are numbered, and which can be undone. No database needed."""
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from unittest.mock import Mock, call

import pytest

from core.errors import Conflict, Forbidden, NotFound, RuleViolation
from core.principal import Principal
from domain.day_log.entities import Day, Finish, Inspection, SignOn, Step
from domain.launch.entities import Launch
from domain.launch.schema import LaunchCreate
from domain.launch.service import LaunchService
from domain.remark.entities import Remark
from domain.repair.entities import Repair
from domain.user.entities import User
from domain.winch.entities import Counters, Winch

SQN_A, SQN_B = "A VGS", "B VGS"
# Already the next day in the UK, but not in UTC.
NOW = datetime(2026, 6, 6, 23, 30, 0, tzinfo=timezone.utc)
DATE = date(2026, 6, 6)
MIDNIGHT = datetime(2026, 6, 7, tzinfo=timezone.utc)
TICK = timedelta(microseconds=1)  # the smallest difference that is saved
CALLER = Principal(subject="user", squadron_id=SQN_A, operator_sn="OP-A")
COUNTERS = Counters(left=7, right=500, hours=100.5)

LAUNCH = LaunchCreate(drum="left", driver_sn="OP-A")

WINCH_REFUSED = "Operator is not authorized for this winch"
FINISHED = "The day has already been finished; no further launches can be recorded."


BY_OP_A = {"service_no": "OP-A", "timestamp": datetime(2026, 6, 6, 8, tzinfo=timezone.utc)}
INSPECTION = Inspection(**BY_OP_A, hours=1)
CABLE_CHECK = Step(**BY_OP_A)
FINISH = Finish(**BY_OP_A, hours=2)


def user(service_no: str, squadron_id: str) -> User:
    return User(service_no=service_no, name=service_no, squadron_id=squadron_id)


def saved_winch(repos, counters: Counters = COUNTERS) -> None:
    repos.winches.get.side_effect = {
        1: Winch(id=1, registration="W1", squadron_id=SQN_A, counters=counters),
        2: Winch(id=2, registration="W2", squadron_id=SQN_B),
    }.get


def saved_day(repos, *, sign_ons: tuple[SignOn, ...] = (), launches: tuple[Launch, ...] = (), **steps: Step) -> None:
    day = Day(winch_id=1, date=DATE, squadron_id=SQN_A, brought_forward=Counters(), sign_ons=list(sign_ons),
              launches=list(launches), **steps)
    repos.days.get.side_effect = lambda winch_id, wanted: {(1, DATE): day}[winch_id, wanted]


def saved(launch_id: str, second: int, drum: str, number: int | None) -> Launch:
    """A launch recorded this many seconds into the hour before NOW."""
    launched_at = NOW - timedelta(hours=1) + timedelta(seconds=second)
    return Launch(id=launch_id, drum=drum, number=number, launched_at=launched_at, operator_sn="OP-A")


@pytest.fixture
def launches(repos, tx):
    """A day on which launches are allowed."""
    saved_winch(repos)
    saved_day(repos, inspection=INSPECTION, cable_check=CABLE_CHECK)
    repos.users.get.side_effect = {
        "OP-A": user("OP-A", SQN_A), "OP-A2": user("OP-A2", SQN_A), "OP-B": user("OP-B", SQN_B),
    }.get
    return LaunchService(tx, now=lambda: NOW)


def saved_remarks(repos, **launch_ids: str | None) -> None:
    """Remarks on that day, each given by its ID and the launch it is about."""
    remarks = [
        Remark(id=remark_id, day=DATE, text="PLF", launch_id=launch_id, added_by="OP-A", added_at=NOW)
        for remark_id, launch_id in launch_ids.items()
    ]
    repos.remarks.list_for_day.side_effect = lambda winch_id, day: {(1, DATE): remarks}[winch_id, day]


def saved_repairs(repos, **launch_ids: str | None) -> dict[str, Repair]:
    """Repairs on that day, each given by its ID and the launch it is about. Those named signed are fully signed."""
    step = Step(service_no="OP-A", timestamp=NOW)
    repairs = {
        repair_id: Repair(id=repair_id, day=DATE, text="Rope", launch_id=launch_id, added_by="OP-A", added_at=NOW,
                          worker=step, supervisor=step if "signed" in repair_id else None)
        for repair_id, launch_id in launch_ids.items()
    }
    repos.repairs.list_for_day.side_effect = lambda winch_id, day: {(1, DATE): list(repairs.values())}[winch_id, day]
    return repairs


def assert_nothing_saved(repos) -> None:
    repos.repairs.save.assert_not_awaited()
    repos.remarks.delete.assert_not_awaited()
    repos.days.add_launch.assert_not_awaited()
    repos.days.delete_launch.assert_not_awaited()
    repos.winches.save_counters.assert_not_awaited()


async def assert_refused(call, repos, error: type[Exception], message: str) -> None:
    with pytest.raises(error) as refused:
        await call
    assert str(refused.value) == message
    assert_nothing_saved(repos)


# --- Recording a launch ---


@pytest.mark.asyncio
@pytest.mark.parametrize(("last", "number"), [(None, 1), (0, 1), (7, 8)])
async def test_a_launch_takes_the_next_number_for_its_drum(last, number, repos, launches):
    saved_winch(repos, replace(COUNTERS, left=last))

    launch = await launches.create_launch(CALLER, 1, LAUNCH)

    assert launch == Launch(id=launch.id, number=number, drum="left", launched_at=NOW, operator_sn="OP-A")
    repos.days.add_launch.assert_awaited_once_with(1, DATE, launch)
    repos.winches.save_counters.assert_awaited_once_with(1, replace(COUNTERS, left=number))


@pytest.mark.asyncio
async def test_a_burn_has_no_number_and_uses_none_up(repos, launches):
    launch = await launches.create_launch(CALLER, 1, LAUNCH.model_copy(update={"is_burn": True}))

    assert (launch.number, launch.launched_at) == (None, NOW)
    repos.days.add_launch.assert_awaited_once_with(1, DATE, launch)
    repos.winches.save_counters.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(("latest", "launched_at"), [
    pytest.param(NOW - TICK, NOW, id="earlier"),
    pytest.param(NOW, NOW + TICK, id="the-same-moment"),
    pytest.param(NOW + timedelta(seconds=5), NOW + timedelta(seconds=5) + TICK, id="this-clock-is-behind"),
    pytest.param(MIDNIGHT - TICK, MIDNIGHT, id="the-last-moment-of-the-day"),
])
async def test_a_launch_is_always_later_than_the_one_before(latest, launched_at, repos, launches):
    """Whichever drum that was on. Copies of the API can have slightly different clocks."""
    before = [replace(saved("a", 1, "left", 1), launched_at=NOW - timedelta(hours=1)),
              replace(saved("b", 2, "right", 1), launched_at=latest)]
    saved_day(repos, cable_check=CABLE_CHECK, launches=before)

    launch = await launches.create_launch(CALLER, 1, LAUNCH)

    assert launch.launched_at == launched_at
    repos.days.add_launch.assert_awaited_once_with(1, DATE, launch)


@pytest.mark.asyncio
async def test_each_launch_has_its_own_id(launches):
    first, second = [await launches.create_launch(CALLER, 1, LAUNCH) for _ in range(2)]

    assert first.id != second.id


@pytest.mark.asyncio
@pytest.mark.parametrize(("winch_id", "driver", "error", "message"), [
    pytest.param(99, "GHOST", NotFound, "Winch not found", id="winch-missing"),
    pytest.param(2, "GHOST", Forbidden, WINCH_REFUSED, id="winch-refused"),
    pytest.param(1, "GHOST", NotFound, "Operator not found", id="driver"),
    pytest.param(1, "OP-A", RuleViolation, FINISHED, id="day-finished"),
])
async def test_launch_refusals_run_in_order(winch_id, driver, error, message, repos, launches):
    saved_day(repos, finish_day=FINISH)

    await assert_refused(launches.create_launch(CALLER, winch_id, LAUNCH.model_copy(update={"driver_sn": driver})),
                         repos, error, message)


@pytest.mark.asyncio
@pytest.mark.parametrize("inspected", [True, False])
async def test_a_launch_needs_a_cable_check(inspected, repos, launches):
    if inspected:
        saved_day(repos, inspection=INSPECTION, sign_ons=(SignOn(**BY_OP_A),))
    else:
        repos.days.get.side_effect = None

    await assert_refused(launches.create_launch(CALLER, 1, LAUNCH), repos, RuleViolation,
                         "A cable check must be signed before launches can be recorded.")


@pytest.mark.asyncio
@pytest.mark.parametrize("change", [
    lambda launches: launches.create_launch(CALLER, 1, LAUNCH),
    lambda launches: launches.undo(CALLER, 1, "a"),
], ids=["launch", "undo"])
async def test_a_change_checks_the_winch_then_reads_the_clock_and_writes_last(change, repos, tx, launches):
    """The database refuses a read after a write. The clock is read late so that times are in the same order as numbers."""
    saved_day(repos, cable_check=CABLE_CHECK, launches=(saved("a", 1, "left", 7),))
    saved_remarks(repos, a="a")
    saved_repairs(repos, a="a")
    calls = Mock()
    for name, repository in vars(repos).items():
        calls.attach_mock(repository, name)
    calls.clock.return_value = NOW

    await change(LaunchService(tx, now=calls.clock))

    names = [name for name, *_ in calls.mock_calls]
    assert names[:4] == ["winches.get", "users.get", "clock", "days.get"]
    is_read = [name.split(".")[-1].startswith(("get", "list_", "clock")) for name in names]
    assert is_read == sorted(is_read, reverse=True), "every read, then every write"
    assert names[-1] == "winches.save_counters"
    assert names[-2] in ("days.add_launch", "days.delete_launch")
    assert names.count("clock") == names.count("days.get") == 1
    assert tx.used == {"run"}


@pytest.mark.asyncio
async def test_the_time_is_the_real_utc_time_unless_told_otherwise(repos, tx, launches):
    repos.days.get.side_effect = lambda winch_id, day: Day(
        winch_id=1, date=day, squadron_id=SQN_A, brought_forward=Counters(), sign_ons=[], launches=[],
        cable_check=CABLE_CHECK,
    )

    before = datetime.now(timezone.utc)
    launch = await LaunchService(tx).create_launch(CALLER, 1, LAUNCH)

    assert before <= launch.launched_at <= datetime.now(timezone.utc)
    assert launch.launched_at.utcoffset() == timedelta(0)


@pytest.mark.asyncio
async def test_nothing_is_recorded_once_someone_else_signs_on(repos, launches):
    saved_day(repos, cable_check=CABLE_CHECK,
              sign_ons=(SignOn(**BY_OP_A), SignOn(**{**BY_OP_A, "service_no": "OP-A2"})))

    await assert_refused(launches.create_launch(CALLER, 1, LAUNCH), repos, Forbidden,
                         "Another operator has signed on to this winch")


# --- Undo ---

NOT_LATEST = "Only the latest launch on a drum can be undone, and this one no longer is."


@pytest.mark.asyncio
@pytest.mark.parametrize(("launch_id", "counters"), [
    pytest.param("c", replace(COUNTERS, left=6), id="left"),
    pytest.param("d", replace(COUNTERS, right=499), id="right"),
])
async def test_undoing_the_latest_launch_on_a_drum_frees_its_number(launch_id, counters, repos, tx, launches):
    tx.times = 2  # a database that retries runs it all again
    saved_day(repos, launches=(
        saved("a", 1, "left", 6), saved("b", 2, "right", 499), saved("c", 3, "left", 7), saved("d", 4, "right", 500),
    ))

    await launches.undo(CALLER, 1, launch_id)

    assert repos.days.delete_launch.await_args_list == [call(1, DATE, launch_id)] * 2
    assert repos.winches.save_counters.await_args_list == [call(1, counters)] * 2


@pytest.mark.asyncio
async def test_undoing_a_launch_deletes_its_remarks_and_no_others(repos, launches):
    saved_day(repos, launches=(saved("a", 1, "left", 6), saved("b", 2, "left", 7), saved("c", 3, "right", 500)))
    saved_remarks(repos, mine="b", older="a", other_drum="c", general=None, mine_too="b")

    await launches.undo(CALLER, 1, "b")

    assert repos.remarks.delete.await_args_list == [call(1, "mine"), call(1, "mine_too")]


@pytest.mark.asyncio
async def test_undoing_a_launch_keeps_its_repairs_without_a_launch(repos, launches):
    saved_day(repos, launches=(saved("a", 1, "left", 6), saved("b", 2, "left", 7), saved("c", 3, "right", 500)))
    repairs = saved_repairs(repos, mine="b", older="a", other_drum="c", general=None, mine_signed="b")

    await launches.undo(CALLER, 1, "b")

    assert repos.repairs.save.await_args_list == [
        call(1, replace(repairs[repair_id], launch_id=None)) for repair_id in ("mine", "mine_signed")
    ]
    repos.repairs.delete.assert_not_awaited()


@pytest.mark.asyncio
async def test_undoing_a_burn_frees_no_number(repos, launches):
    saved_day(repos, launches=(saved("a", 1, "left", 7), saved("b", 2, "left", None)))

    await launches.undo(CALLER, 1, "b")

    repos.days.delete_launch.assert_awaited_once_with(1, DATE, "b")
    repos.winches.save_counters.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("launch_id", ["a", "zzz", ""], ids=["older", "not-one-of-todays", "blank"])
async def test_any_other_launch_cannot_be_undone(launch_id, repos, launches):
    saved_day(repos, launches=(saved("a", 1, "left", 6), saved("b", 2, "right", 500), saved("c", 3, "left", 7)))

    await assert_refused(launches.undo(CALLER, 1, launch_id), repos, Conflict, NOT_LATEST)


@pytest.mark.asyncio
async def test_there_is_nothing_to_undo_before_the_inspection(repos, launches):
    repos.days.get.side_effect = None

    await assert_refused(launches.undo(CALLER, 1, "a"), repos, Conflict, NOT_LATEST)


@pytest.mark.asyncio
@pytest.mark.parametrize(("winch_id", "error", "message"), [
    pytest.param(99, NotFound, "Winch not found", id="winch-missing"),
    pytest.param(2, Forbidden, WINCH_REFUSED, id="winch-refused"),
    pytest.param(1, Conflict, "The day has already been finished.", id="day-finished"),
])
async def test_undo_refusals_run_in_order(winch_id, error, message, repos, launches):
    saved_day(repos, finish_day=FINISH)

    await assert_refused(launches.undo(CALLER, winch_id, "zzz"), repos, error, message)
