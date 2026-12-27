from collections.abc import Callable
from datetime import datetime

from core.clock import utc_now
from core.errors import Conflict, RuleViolation
from core.principal import Principal
from database.transaction import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import DayProgress
from domain.launch.entities import Launch, NewLaunch
from domain.launch.schema import LaunchCreate
from domain.repositories import Repos


class LaunchService:
    """Everything that changes a launch locks the winch first, so nothing else can be recorded or
    finished meanwhile. The clock is read after the lock, which keeps times in the same order as numbers.
    """

    def __init__(self, tx: TransactionRunner[Repos], now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._now = now
        self._authz = AuthorizationService()

    async def create_launch(self, principal: Principal, winch_id: int, payload: LaunchCreate) -> Launch:
        return await self._tx.run(lambda repos: self._create_launch(repos, principal, winch_id, payload))

    async def undo(self, principal: Principal, winch_id: int, launch_id: int) -> None:
        await self._tx.run(lambda repos: self._undo(repos, principal, winch_id, launch_id))

    async def _create_launch(self, repos: Repos, principal: Principal, winch_id: int, payload: LaunchCreate) -> Launch:
        winch = await self._authz.lock_winch(repos, principal, winch_id)
        now = self._now()
        progress = DayProgress(await repos.day_logs.list_for_day(winch.id, now.date()))
        await self._authz.launch_operator(repos, principal, payload.driver_sn, progress.sign_on)
        if progress.finish:
            raise RuleViolation("The day has already been finished; no further launches can be recorded.")
        if not progress.cable_check:
            raise RuleViolation("A cable check must be signed before launches can be recorded.")

        number = None if payload.is_burn else (await repos.launches.last_number(winch.id, payload.drum) or 0) + 1
        return await repos.launches.add(NewLaunch(
            launch_number=number,
            squadron_id=winch.squadron_id,
            winch_id=winch.id,
            drum=payload.drum,
            timestamp=now,
            operator_sn=payload.driver_sn,
        ))

    async def _undo(self, repos: Repos, principal: Principal, winch_id: int, launch_id: int) -> None:
        winch = await self._authz.lock_winch(repos, principal, winch_id)
        today = self._now().date()
        if DayProgress(await repos.day_logs.list_for_day(winch.id, today)).finish:
            raise Conflict("The day has already been finished.")
        # Listed in the order they were saved, so each drum ends up with its newest.
        latest = {launch.drum: launch.launch_id for launch in await repos.launches.list_for_day(winch.id, today)}
        if launch_id not in latest.values():
            raise Conflict("Only the latest launch on a drum can be undone, and this one no longer is.")
        await repos.launches.delete(launch_id)
