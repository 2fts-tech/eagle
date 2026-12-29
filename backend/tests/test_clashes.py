"""What is saved when people do things at the same moment.

Each test makes its own winch and users under random IDs, so these can also run on a real database.
"""
import asyncio
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
from itertools import count
from random import randrange
from uuid import uuid4

import pytest
import pytest_asyncio
from google.cloud.firestore import AsyncClient, FieldFilter

from conftest import save_world
from core.errors import Conflict, DatabaseUnavailable, Forbidden, NotFound
from core.principal import Principal
from database.firestore import PROJECT, TransactionRunner
from domain.day_log.entities import Day
from domain.day_log.repository import DayRepository
from domain.day_log.schema import FinishCreate, InspectionCreate, SignOnCreate
from domain.day_log.service import DayLogService
from domain.launch.schema import LaunchCreate
from domain.launch.service import LaunchService
from domain.remark.entities import Remark
from domain.remark.schema import RemarkCreate
from domain.remark.service import RemarkService
from domain.repair.entities import Repair
from domain.repair.schema import RepairCreate, RepairView
from domain.repair.service import RepairService
from domain.repositories import Repos
from domain.user.identity import ClerkProfile
from domain.user.service import UserService
from domain.winch.entities import Winch
from domain.winch.service import WinchService

INSPECTION = InspectionCreate(left=10, right=20, hours=1)
REPEATS = 2  # each clash takes about 2 seconds on the emulator


async def at_once(*calls: Awaitable) -> list:
    """Each call's result, or the error it raised."""
    return await asyncio.gather(*calls, return_exceptions=True)


class World:
    """One winch and one operator in a squadron of their own."""

    def __init__(self, client: AsyncClient, runner):
        self.client = client
        self.runner = runner
        self.tag = uuid4().hex
        self.winch_id = randrange(10**9, 10**10)
        self.me = Principal(subject=f"user_{self.tag}", squadron_id=self.tag, operator_sn=self.tag)
        self.launches = LaunchService(runner)
        self.day_logs = DayLogService(runner, WinchService(runner))
        self.remarks = RemarkService(runner)
        self.repairs = RepairService(runner)

    async def open_day(self) -> None:
        await self.day_logs.sign_inspection(self.me, self.winch_id, INSPECTION)
        await self.day_logs.sign_cable_check(self.me, self.winch_id)

    def launch(self, is_burn: bool = False) -> Awaitable:
        launch = LaunchCreate(drum="left", driver_sn=self.tag, is_burn=is_burn)
        return self.launches.create_launch(self.me, self.winch_id, launch)

    def remark(self, launch_id: str | None = None) -> Awaitable:
        return self.remarks.add(self.me, self.winch_id, RemarkCreate(id=uuid4(), text="PLF", launch_id=launch_id))

    async def colleague(self) -> Principal:
        """Someone else in the same squadron."""
        service_no = uuid4().hex
        await save_world(self.client, {}, {service_no: self.tag})
        return Principal(subject=f"user_{service_no}", squadron_id=self.tag, operator_sn=service_no)

    def repair(self, launch_id: str | None = None, signing_as: str | None = None) -> Awaitable:
        repair = RepairCreate(id=uuid4(), text="Rope", launch_id=launch_id, signing_as=signing_as)
        return self.repairs.add(self.me, self.winch_id, repair)

    def sign(self, who: Principal, repair_id: str, role: str) -> Awaitable:
        return self.repairs.sign(who, self.winch_id, repair_id, role)

    def undo(self, launch_id: str) -> Awaitable:
        return self.launches.undo(self.me, self.winch_id, launch_id)

    def finish(self) -> Awaitable:
        return self.day_logs.finish(self.me, self.winch_id, FinishCreate(hours=2))

    def sign_in(self, subject: str, service_no: str) -> Awaitable:
        async def profile(subject: str) -> ClerkProfile:
            return ClerkProfile(service_no=service_no, name="Jane Smith", squadron_id=self.tag)

        return UserService(self.runner, profile).refresh(subject)

    async def saved(self) -> tuple[Winch, Day]:
        async def read(repos):
            [date] = await repos.days.list_dates(self.winch_id)
            return await repos.winches.get(self.winch_id), await repos.days.get(self.winch_id, date)

        return await self.runner.read(read)

    async def saved_remarks(self) -> list[Remark]:
        async def read(repos):
            [date] = await repos.days.list_dates(self.winch_id)
            return await repos.remarks.list_for_day(self.winch_id, date)

        return await self.runner.read(read)

    async def saved_repairs(self) -> list[Repair]:
        async def read(repos):
            [date] = await repos.days.list_dates(self.winch_id)
            return await repos.repairs.list_for_day(self.winch_id, date)

        return await self.runner.read(read)

    async def users_in_squadron(self) -> list[str]:
        found = self.client.collection("users").where(filter=FieldFilter("squadron_id", "==", self.tag))
        return sorted([user.id async for user in found.stream() if user.id != self.tag])


@pytest_asyncio.fixture
async def new_world(runner):
    client = AsyncClient(project=PROJECT)
    worlds = []

    async def make() -> World:
        world = World(client, runner)
        worlds.append(world)
        await save_world(client, {world.winch_id: world.tag}, {world.tag: world.tag})
        return world

    yield make

    for world in worlds:
        await client.recursive_delete(client.document("winches", str(world.winch_id)))
        for service_no in (world.tag, *await world.users_in_squadron()):
            await client.document("users", service_no).delete()
        await client.document("squadrons", world.tag).delete()


def assert_numbers_are_right(winch: Winch, day: Day) -> None:
    numbers = [launch.number for launch in day.launches]
    assert numbers == list(range(11, 11 + len(numbers))), "no gap, no repeat, in the order they were saved"
    assert winch.counters.left == 10 + len(numbers)
    times = [launch.launched_at for launch in day.launches]
    assert times == sorted(set(times)), "no two at the same moment"


@pytest.mark.asyncio
async def test_twenty_launches_on_one_drum(new_world):
    world = await new_world()
    await world.open_day()
    # On a slow emulator, the usual 8 seconds can pass before any of the twenty is saved.
    world.launches = LaunchService(TransactionRunner(Repos, time_limit=60))

    results = await at_once(*(world.launch() for _ in range(20)))

    saved = {launch.id for launch in results if not isinstance(launch, Exception)}
    assert all(isinstance(result, DatabaseUnavailable) for result in results if isinstance(result, Exception))
    winch, day = await world.saved()
    assert {launch.id for launch in day.launches} >= saved, "a launch that was confirmed must be saved"
    assert saved
    assert_numbers_are_right(winch, day)


@pytest.mark.asyncio
@pytest.mark.parametrize("is_burn", [False, True])
async def test_a_launch_and_a_finish(is_burn, new_world):
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()

        launched, finished = await at_once(world.launch(is_burn), world.finish())

        assert not isinstance(finished, Exception)
        winch, day = await world.saved()
        assert len(day.launches) == (0 if isinstance(launched, Exception) else 1)
        assert all(launch.launched_at <= day.finish_day.timestamp for launch in day.launches)
        assert winch.counters.hours == 2
        if not is_burn:
            assert_numbers_are_right(winch, day)


@pytest.mark.asyncio
async def test_a_launch_and_an_undo(new_world):
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()
        first = await world.launch()

        launched, undone = await at_once(world.launch(), world.launches.undo(world.me, world.winch_id, first.id))

        assert not isinstance(launched, Exception)
        assert undone is None or isinstance(undone, Conflict)
        winch, day = await world.saved()
        assert len(day.launches) == (1 if undone is None else 2)
        assert_numbers_are_right(winch, day)


@pytest.mark.asyncio
async def test_a_remark_and_an_undo_of_its_launch(new_world):
    """No remark may be left behind on a launch that is gone."""
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()
        launch = await world.launch()

        remarked, undone = await at_once(world.remark(launch.id), world.undo(launch.id))

        assert undone is None
        assert isinstance(remarked, (Remark, NotFound))
        assert await world.saved_remarks() == []


@pytest.mark.asyncio
async def test_a_remark_and_a_finish(new_world):
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()

        remarked, finished = await at_once(world.remark(), world.finish())

        assert not isinstance(finished, Exception)
        assert isinstance(remarked, (Remark, Conflict))
        assert await world.saved_remarks() == ([remarked] if isinstance(remarked, Remark) else [])


@pytest.mark.asyncio
async def test_a_repair_and_a_finish(new_world):
    """No day may be finished with a signature missing, so one of the two has to be refused."""
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()

        added, finished = await at_once(world.repair(), world.finish())

        assert [isinstance(result, Conflict) for result in (added, finished)].count(True) == 1
        _, day = await world.saved()
        assert len(await world.saved_repairs()) == (1 if day.finish_day is None else 0)


@pytest.fixture
def halfway(monkeypatch):
    """Makes a second call when the first has read everything and is about to save, which chance rarely does.

    It gets two seconds to finish first. If the database makes it wait for the first, it finishes afterwards.
    """
    def halfway(save: str, second_call: Callable[[], Awaitable]) -> list[asyncio.Future]:
        real_save, calls = getattr(DayRepository, save), []

        async def call_then_save(*args) -> None:
            if not calls:
                calls.append(asyncio.ensure_future(second_call()))
                await asyncio.wait(calls, timeout=2)
            await real_save(*args)

        monkeypatch.setattr(DayRepository, save, call_then_save)
        return calls

    return halfway


@pytest.mark.asyncio
async def test_a_repair_added_halfway_through_a_finish(new_world, halfway):
    world = await new_world()
    await world.open_day()
    adding = halfway("save_finish", world.repair)

    [finished] = await at_once(world.finish())
    [added] = await at_once(*adding)

    assert [isinstance(result, Conflict) for result in (added, finished)].count(True) == 1
    _, day = await world.saved()
    assert len(await world.saved_repairs()) == (1 if day.finish_day is None else 0)


@pytest.mark.asyncio
async def test_a_repair_added_halfway_through_an_undo_of_its_launch(new_world, halfway):
    """No repair may be left on a launch that is gone."""
    world = await new_world()
    await world.open_day()
    launch = await world.launch()
    adding = halfway("delete_launch", lambda: world.repair(launch.id))

    await world.undo(launch.id)
    [added] = await at_once(*adding)

    assert isinstance(added, (RepairView, NotFound))
    assert [repair.launch_id for repair in await world.saved_repairs()] == (
        [None] if isinstance(added, RepairView) else []
    )


@pytest.mark.asyncio
async def test_a_signature_halfway_through_an_undo_of_the_launch(new_world, halfway):
    """Both change the repair, and neither change may be lost."""
    world = await new_world()
    await world.open_day()
    launch = await world.launch()
    repair = await world.repair(launch.id)
    signing = halfway("delete_launch", lambda: world.sign(world.me, repair.id, "worker"))

    await world.undo(launch.id)
    [signed] = await at_once(*signing)

    assert isinstance(signed, RepairView)
    [saved] = await world.saved_repairs()
    assert (saved.launch_id, saved.signers) == (None, [world.tag])


@pytest.mark.asyncio
async def test_two_people_signing_as_the_same_role(new_world):
    """The first one saved must not be overwritten."""
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()
        repair = await world.repair()

        results = await at_once(*(
            world.sign(who, repair.id, "supervisor") for who in (world.me, await world.colleague())
        ))

        [signed] = [result for result in results if not isinstance(result, Conflict)]
        [saved] = await world.saved_repairs()
        assert saved.signers == [signed.supervisor.service_no]


@pytest.mark.asyncio
async def test_one_person_signing_as_both_roles(new_world):
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()
        repair = await world.repair()

        results = await at_once(*(world.sign(world.me, repair.id, role) for role in ("worker", "supervisor")))

        assert sorted(type(result).__name__ for result in results) == ["RepairView", "RuleViolation"]
        [saved] = await world.saved_repairs()
        assert saved.signers == [world.tag]


@pytest.mark.asyncio
async def test_the_worker_and_the_supervisor_signing_together(new_world):
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()
        repair, colleague = await world.repair(), await world.colleague()

        results = await at_once(world.sign(world.me, repair.id, "worker"),
                                world.sign(colleague, repair.id, "supervisor"))

        assert not any(isinstance(result, Exception) for result in results)
        [saved] = await world.saved_repairs()
        assert saved.signers == [world.tag, colleague.operator_sn]


@pytest.mark.asyncio
async def test_a_last_signature_and_a_delete(new_world):
    """A repair both people have signed must never disappear."""
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()
        repair, colleague = await world.repair(signing_as="worker"), await world.colleague()

        signed, deleted = await at_once(world.sign(colleague, repair.id, "supervisor"),
                                        world.repairs.delete(world.me, world.winch_id, repair.id))

        if isinstance(signed, RepairView):
            assert isinstance(deleted, Conflict)
            assert len(await world.saved_repairs()) == 1
        else:
            assert (type(signed), deleted) == (NotFound, None)
            assert await world.saved_repairs() == []


class LosesTheReply:
    """If a save goes through but the reply is lost, Google's library sends it again, is refused, and starts over."""

    def __init__(self, runner):
        self._runner = runner

    async def run(self, fn):
        await self._runner.run(fn)
        return await self._runner.run(fn)


@pytest.mark.asyncio
@pytest.mark.parametrize("is_burn", [False, True])
async def test_a_launch_whose_reply_is_lost_is_saved_once(is_burn, new_world):
    world = await new_world()
    await world.open_day()
    world.launches = LaunchService(LosesTheReply(world.runner))

    launch = await world.launch(is_burn)

    winch, day = await world.saved()
    assert day.launches == [launch]
    assert winch.counters.left == (10 if is_burn else 11)


@pytest.mark.asyncio
async def test_a_remark_whose_reply_is_lost_is_saved_once(new_world):
    world = await new_world()
    await world.open_day()
    world.remarks = RemarkService(LosesTheReply(world.runner))

    remark = await world.remark()

    assert await world.saved_remarks() == [remark]


@pytest.mark.asyncio
async def test_a_repair_or_signature_whose_reply_is_lost_is_saved_once(new_world):
    world = await new_world()
    await world.open_day()
    world.repairs = RepairService(LosesTheReply(world.runner))

    repair = await world.repair(signing_as="worker")
    signed = await world.sign(await world.colleague(), repair.id, "supervisor")

    [saved] = await world.saved_repairs()
    assert (saved.id, saved.signers) == (repair.id, [signed.worker.service_no, signed.supervisor.service_no])


@pytest.mark.asyncio
async def test_a_clock_that_goes_backwards_never_mixes_up_the_launches(new_world):
    """Copies of the API can have slightly different clocks, and each undo must still find the latest launch."""
    world = await new_world()
    await world.open_day()
    noon = datetime.now(timezone.utc).replace(hour=12, minute=0, second=0, microsecond=0)
    clock = (noon - timedelta(seconds=n) for n in count())
    world.launches = LaunchService(world.runner, now=lambda: next(clock))

    first, burn, last = [await world.launch(is_burn) for is_burn in (False, True, False)]

    winch, day = await world.saved()
    assert [launch.id for launch in day.launches] == [first.id, burn.id, last.id]
    for launch, wrong, left in ((last, burn, 11), (burn, first, 11), (first, last, 10)):
        with pytest.raises(Conflict):
            await world.launches.undo(world.me, world.winch_id, wrong.id)
        await world.launches.undo(world.me, world.winch_id, launch.id)
        winch, _ = await world.saved()
        assert winch.counters.left == left


@pytest.mark.asyncio
async def test_two_inspections(new_world):
    for _ in range(REPEATS):
        world = await new_world()

        results = await at_once(*(
            world.day_logs.sign_inspection(world.me, world.winch_id, InspectionCreate(left=left, right=20, hours=1))
            for left in (10, 11)
        ))

        assert sorted(type(result).__name__ for result in results) == ["Conflict", "Today"]
        winch, day = await world.saved()
        assert winch.counters.left == day.brought_forward.left == day.inspection.corrected["left"]


@pytest.mark.asyncio
async def test_two_cable_checks(new_world):
    """Neither changes the winch's own record, so only the day can show the clash."""
    for _ in range(REPEATS):
        world = await new_world()
        await world.day_logs.sign_inspection(world.me, world.winch_id, INSPECTION)

        results = await at_once(*(world.day_logs.sign_cable_check(world.me, world.winch_id) for _ in range(2)))

        assert sorted(type(result).__name__ for result in results) == ["Conflict", "Today"]


@pytest.mark.asyncio
async def test_two_finishes(new_world):
    """The first one saved must not be overwritten."""
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()

        results = await at_once(*(
            world.day_logs.finish(world.me, world.winch_id, FinishCreate(hours=hours)) for hours in (2, 3)
        ))

        [finished] = [result for result in results if not isinstance(result, Conflict)]
        winch, day = await world.saved()
        assert finished.finish_hours == day.finish_day.hours == winch.counters.hours


@pytest.mark.asyncio
async def test_two_sign_ons(new_world):
    for _ in range(REPEATS):
        world = await new_world()
        await world.open_day()

        results = await at_once(*(
            world.day_logs.sign_on(world.me, world.winch_id, SignOnCreate(trainee_sn=None)) for _ in range(2)
        ))

        assert not any(isinstance(result, Exception) for result in results)
        _, day = await world.saved()
        assert len(day.sign_ons) == 2


@pytest.mark.asyncio
async def test_two_first_sign_ins_by_one_user(new_world):
    for _ in range(REPEATS):
        world = await new_world()
        new = uuid4().hex

        first, second = await at_once(*(world.sign_in(f"user_{new}", new) for _ in range(2)))

        assert first == second
        assert first.service_no == new
        assert await world.users_in_squadron() == [new]


@pytest.mark.asyncio
async def test_one_login_linked_to_two_service_numbers(new_world):
    for _ in range(REPEATS):
        world = await new_world()
        new = uuid4().hex

        results = await at_once(*(world.sign_in(f"user_{new}", f"{new}-{n}") for n in range(2)))

        assert [type(result) for result in results].count(Forbidden) == 1
        assert len(await world.users_in_squadron()) == 1
