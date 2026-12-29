"""When a repair can be added, and what is saved. No database needed."""
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from unittest.mock import Mock
from uuid import UUID

import pytest

from core.errors import Conflict, Forbidden, NotFound, RuleViolation
from core.principal import Principal
from domain.day_log.entities import Day, Finish, Inspection, Step
from domain.launch.entities import Launch
from domain.repair.entities import Repair
from domain.repair.schema import RepairCreate
from domain.repair.service import RepairService
from domain.user.entities import User
from domain.winch.entities import Counters, Winch

# Already the next day in the UK, but not in UTC.
NOW = datetime(2026, 6, 6, 23, 30, 0, tzinfo=timezone.utc)
NINE = datetime(2026, 6, 6, 9, 0, 0, tzinfo=timezone.utc)
DATE = date(2026, 6, 6)
CALLER = Principal(subject="user", squadron_id="A VGS", operator_sn="OP-A")
BY_OP_A, BY_OP_B = (Step(service_no=service_no, timestamp=NINE) for service_no in ("OP-A", "OP-B"))
INSPECTION = Inspection(service_no="OP-A", timestamp=NINE, hours=1)
LAUNCH = Launch(id="launch-1", number=7, drum="left", launched_at=NINE, operator_sn="OP-A")
ID = UUID("6f1c1f0e-4c1b-4a57-9d0e-0d5b8c1f2a3b")
NEW = RepairCreate(id=ID, text="Shackle", launch_id=None, signing_as=None)
SAVED = Repair(id=str(ID), day=DATE, text="New rope", launch_id="launch-1", added_by="OP-B", added_at=NINE)
JANE, BOB = {"service_no": "OP-A", "name": "Jane Smith"}, {"service_no": "OP-B", "name": "Bob Birch"}


def saved_day(repos, **steps) -> None:
    day = Day(winch_id=1, date=DATE, squadron_id="A VGS", brought_forward=Counters(), sign_ons=[],
              launches=[LAUNCH], **steps)
    repos.days.get.side_effect = lambda winch_id, wanted: {(1, DATE): day}[winch_id, wanted]


def saved_repair(repos, **changes) -> Repair:
    repair = replace(SAVED, **changes)
    repos.repairs.get.side_effect = lambda winch_id, repair_id: {(1, str(ID)): repair}[winch_id, repair_id]
    return repair


@pytest.fixture
def repairs(repos, tx):
    """An inspected day with one launch."""
    repos.winches.get.side_effect = {
        1: Winch(id=1, registration="W1", squadron_id="A VGS"), 2: Winch(id=2, registration="W2", squadron_id="B VGS"),
    }.get
    users = {
        "OP-A": User(service_no="OP-A", name="Jane Smith", squadron_id="A VGS"),
        "OP-B": User(service_no="OP-B", name="Bob Birch", squadron_id="A VGS"),
    }
    repos.users.get.side_effect = users.get
    repos.users.list_by_service_no.side_effect = lambda numbers: [users[sn] for sn in set(numbers) if sn in users]
    saved_day(repos, inspection=INSPECTION)
    return RepairService(tx, now=lambda: NOW)


async def assert_refused(call, repos, error: type[Exception], message: str) -> None:
    with pytest.raises(error) as refused:
        await call
    assert str(refused.value) == message
    repos.repairs.save.assert_not_awaited()
    repos.repairs.delete.assert_not_awaited()


ACTIONS = pytest.mark.parametrize("act", [
    lambda repairs, winch_id: repairs.add(CALLER, winch_id, NEW),
    lambda repairs, winch_id: repairs.get(CALLER, winch_id, str(ID)),
    lambda repairs, winch_id: repairs.sign(CALLER, winch_id, str(ID), "worker"),
    lambda repairs, winch_id: repairs.delete(CALLER, winch_id, str(ID)),
], ids=["add", "get", "sign", "delete"])


@pytest.mark.asyncio
@ACTIONS
@pytest.mark.parametrize(("winch_id", "error", "message"), [
    (99, NotFound, "Winch not found"), (2, Forbidden, "Operator is not authorized for this winch"),
])
async def test_the_winch_is_checked_first(act, winch_id, error, message, repos, repairs):
    await assert_refused(act(repairs, winch_id), repos, error, message)
    repos.repairs.get.assert_not_awaited()
    repos.days.get.assert_not_awaited()


# --- Add ---


@pytest.mark.asyncio
@pytest.mark.parametrize("launch_id", ["launch-1", None])
@pytest.mark.parametrize(("signing_as", "signed"), [
    ("worker", {"worker"}), ("supervisor", {"supervisor"}), (None, set()),
])
async def test_adding_a_repair_signs_it_if_the_caller_took_part(signing_as, signed, launch_id, repos, repairs):
    view = await repairs.add(
        CALLER, 1, RepairCreate(id=ID, text=" New rope ", launch_id=launch_id, signing_as=signing_as),
    )

    repos.repairs.save.assert_awaited_once_with(1, Repair(
        id=str(ID), day=DATE, text="New rope", launch_id=launch_id, added_by="OP-A", added_at=NOW,
        **{role: Step(service_no="OP-A", timestamp=NOW) for role in signed},
    ))
    assert view.model_dump() == {
        "id": str(ID), "text": "New rope", "launch_id": launch_id, "added_at": NOW,
        "worker": None, "supervisor": None, **{role: JANE for role in signed}, "can_delete": True,
    }


@pytest.mark.asyncio
async def test_a_repair_sent_again_is_answered_with_the_saved_one(repos, repairs):
    """Even after the finish, so the operator learns that it was saved. It cannot be used to change one."""
    saved_repair(repos, worker=BY_OP_B)
    saved_day(repos, inspection=INSPECTION, finish_day=Finish(service_no="OP-A", timestamp=NOW, hours=2))

    view = await repairs.add(CALLER, 1, NEW)

    assert (view.text, view.launch_id, view.worker.model_dump(), view.supervisor) == ("New rope", "launch-1", BOB, None)
    repos.repairs.save.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_repair_on_a_launch_that_is_not_in_the_day_is_refused(repos, repairs):
    await assert_refused(repairs.add(CALLER, 1, NEW.model_copy(update={"launch_id": "launch-2"})), repos,
                         NotFound, "Launch not found")


@pytest.mark.asyncio
async def test_no_repair_can_be_added_once_the_day_is_finished(repos, repairs):
    saved_day(repos, inspection=INSPECTION, finish_day=Finish(service_no="OP-A", timestamp=NOW, hours=2))

    await assert_refused(repairs.add(CALLER, 1, NEW), repos, Conflict, "The day has already been finished.")


@pytest.mark.asyncio
async def test_no_repair_can_be_added_before_the_inspection(repos, repairs):
    """Or a screen left open past midnight would save it to the wrong day."""
    repos.days.get.side_effect = None

    await assert_refused(repairs.add(CALLER, 1, NEW), repos, Conflict, "Today's inspection has not been signed yet.")


@pytest.mark.asyncio
async def test_the_clock_is_read_after_the_winch_and_the_save_is_last(repos, tx, repairs):
    """The database refuses a read after a write."""
    calls = Mock()
    for name, repository in vars(repos).items():
        calls.attach_mock(repository, name)
    calls.clock.return_value = NOW

    await RepairService(tx, now=calls.clock).add(CALLER, 1, NEW)

    assert [name for name, *_ in calls.mock_calls] == [
        "winches.get", "users.get", "repairs.get", "clock", "days.get", "users.list_by_service_no", "repairs.save",
    ]


# --- Read ---


@pytest.mark.asyncio
async def test_reading_a_repair_gives_what_a_signer_needs_to_see_even_the_next_day(repos, tx, repairs):
    saved_repair(repos, worker=BY_OP_A)
    tomorrow = RepairService(tx, now=lambda: NOW + timedelta(days=1))

    view = await tomorrow.get(CALLER, 1, str(ID))

    assert view.model_dump() == {
        "id": str(ID), "text": "New rope", "launch_id": "launch-1", "added_at": NINE,
        "worker": JANE, "supervisor": None, "can_delete": False,
        "registration": "W1", "day": DATE, "added_by": BOB, "launch": {"drum": "left", "number": 7},
    }
    assert tx.used == {"read"}, "it holds up nobody who is saving"


@pytest.mark.asyncio
async def test_a_repair_with_no_launch_is_read_without_one(repos, repairs):
    saved_repair(repos, launch_id=None)

    assert (await repairs.get(CALLER, 1, str(ID))).launch is None


@pytest.mark.asyncio
async def test_a_repair_that_is_not_there_is_not_found(repos, repairs):
    for call in (repairs.get(CALLER, 1, str(ID)), repairs.sign(CALLER, 1, str(ID), "worker"),
                 repairs.delete(CALLER, 1, str(ID))):
        await assert_refused(call, repos, NotFound, "Repair not found")


# --- Sign ---


@pytest.mark.asyncio
@pytest.mark.parametrize(("role", "other"), [("worker", "supervisor"), ("supervisor", "worker")])
@pytest.mark.parametrize("already", [None, BY_OP_B])
async def test_signing_records_the_caller_and_the_time_and_keeps_the_rest(role, other, already, repos, repairs):
    """The day is not looked at, because a repair can be signed at any time."""
    saved = saved_repair(repos, **{other: already})

    view = await repairs.sign(CALLER, 1, str(ID), role)

    signed = replace(saved, **{role: Step(service_no="OP-A", timestamp=NOW)})
    repos.repairs.save.assert_awaited_once_with(1, signed)
    assert view.model_dump() == {
        "id": str(ID), "text": "New rope", "launch_id": "launch-1", "added_at": NINE,
        role: JANE, other: BOB if already else None, "can_delete": False,
    }
    repos.days.get.assert_not_awaited()


@pytest.mark.asyncio
async def test_signing_again_as_the_same_role_changes_nothing(repos, repairs):
    saved_repair(repos, worker=BY_OP_A, supervisor=BY_OP_B)

    view = await repairs.sign(CALLER, 1, str(ID), "worker")

    assert view.worker.model_dump() == JANE
    repos.repairs.save.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(("role", "signed", "error", "message"), [
    ("worker", {"worker": BY_OP_B}, Conflict, "Someone else has already signed as the worker."),
    ("supervisor", {"supervisor": BY_OP_B}, Conflict, "Someone else has already signed as the supervisor."),
    ("supervisor", {"worker": BY_OP_A}, RuleViolation, "You signed as the worker, so someone else must be the supervisor."),
    ("worker", {"supervisor": BY_OP_A}, RuleViolation, "You signed as the supervisor, so someone else must be the worker."),
])
async def test_the_worker_and_the_supervisor_are_two_people_and_neither_is_replaced(
    role, signed, error, message, repos, repairs
):
    saved_repair(repos, **signed)

    await assert_refused(repairs.sign(CALLER, 1, str(ID), role), repos, error, message)


# --- Delete ---


@pytest.mark.asyncio
@pytest.mark.parametrize("signed", [{}, {"worker": BY_OP_A}, {"supervisor": BY_OP_A}], ids=["neither", "worker", "supervisor"])
async def test_whoever_added_a_repair_can_delete_it_while_nobody_else_has_signed(signed, repos, repairs):
    saved_repair(repos, added_by="OP-A", **signed)
    assert (await repairs.get(CALLER, 1, str(ID))).can_delete

    await repairs.delete(CALLER, 1, str(ID))

    repos.repairs.delete.assert_awaited_once_with(1, str(ID))


@pytest.mark.asyncio
@pytest.mark.parametrize("signed", [
    {"worker": BY_OP_B}, {"supervisor": BY_OP_B}, {"worker": BY_OP_A, "supervisor": BY_OP_B},
], ids=["worker", "supervisor", "both"])
async def test_a_repair_that_someone_else_has_signed_cannot_be_deleted(signed, repos, repairs):
    saved_repair(repos, added_by="OP-A", **signed)

    assert not (await repairs.get(CALLER, 1, str(ID))).can_delete
    await assert_refused(repairs.delete(CALLER, 1, str(ID)), repos, Conflict,
                         "Someone else has signed this repair, so it cannot be deleted.")


@pytest.mark.asyncio
@pytest.mark.parametrize("signed", [{}, {"worker": BY_OP_A}], ids=["unsigned", "signed by the caller"])
async def test_nobody_can_delete_a_repair_that_someone_else_added(signed, repos, repairs):
    saved_repair(repos, added_by="OP-B", **signed)

    assert not (await repairs.get(CALLER, 1, str(ID))).can_delete
    await assert_refused(repairs.delete(CALLER, 1, str(ID)), repos, Forbidden,
                         "Only the person who added a repair can delete it.")
