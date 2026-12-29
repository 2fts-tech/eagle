from collections.abc import Callable
from dataclasses import replace
from datetime import datetime, timedelta
from uuid import uuid4

from core.clock import utc_now
from core.errors import Conflict, RuleViolation
from core.principal import Principal
from database.firestore import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import DayProgress
from domain.launch.entities import Launch
from domain.launch.schema import LaunchCreate
from domain.repositories import Repos


class LaunchService:
    """Each change reads the winch and its day in the same transaction as it saves, so if anyone else
    changes them meanwhile, it runs again.
    """

    def __init__(self, tx: TransactionRunner[Repos], now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._now = now
        self._authz = AuthorizationService()

    async def create_launch(self, principal: Principal, winch_id: int, payload: LaunchCreate) -> Launch:
        launch_id = uuid4().hex  # made here so that it stays the same if the transaction runs again
        return await self._tx.run(lambda repos: self._create_launch(repos, principal, winch_id, launch_id, payload))

    async def undo(self, principal: Principal, winch_id: int, launch_id: str) -> None:
        await self._tx.run(lambda repos: self._undo(repos, principal, winch_id, launch_id))

    async def _create_launch(
        self, repos: Repos, principal: Principal, winch_id: int, launch_id: str, payload: LaunchCreate
    ) -> Launch:
        winch = await self._authz.winch(repos, principal, winch_id)
        now = self._now()
        day = await repos.days.get(winch.id, now.date())
        # If a save's reply is lost, this runs again although the launch has been saved.
        for launch in day.launches if day else ():
            if launch.id == launch_id:
                return launch

        progress = DayProgress(day)
        await self._authz.launch_operator(repos, principal, payload.driver_sn, progress.sign_on)
        if progress.finish:
            raise RuleViolation("The day has already been finished; no further launches can be recorded.")
        if not progress.cable_check:
            raise RuleViolation("A cable check must be signed before launches can be recorded.")

        # Copies of the API can have slightly different clocks. A launch dated before the last one
        # would make undo pick the wrong launch.
        if day.launches:
            now = max(now, day.launches[-1].launched_at + timedelta(microseconds=1))
        launch = Launch(
            id=launch_id,
            number=None if payload.is_burn else (getattr(winch.counters, payload.drum) or 0) + 1,
            drum=payload.drum,
            launched_at=now,
            operator_sn=payload.driver_sn,
        )
        await repos.days.add_launch(winch.id, day.date, launch)
        if not launch.is_burn:
            await repos.winches.save_counters(winch.id, replace(winch.counters, **{launch.drum: launch.number}))
        return launch

    async def _undo(self, repos: Repos, principal: Principal, winch_id: int, launch_id: str) -> None:
        winch = await self._authz.winch(repos, principal, winch_id)
        day = await repos.days.get(winch.id, self._now().date())
        if DayProgress(day).finish:
            raise Conflict("The day has already been finished.")
        # Listed in the order they were saved, so each drum ends up with its newest.
        latest = {launch.drum: launch for launch in day.launches} if day else {}
        launch = next((launch for launch in latest.values() if launch.id == launch_id), None)
        if launch is None:
            raise Conflict("Only the latest launch on a drum can be undone, and this one no longer is.")

        remarks = await repos.remarks.list_for_day(winch.id, day.date)
        repairs = await repos.repairs.list_for_day(winch.id, day.date)
        for remark in remarks:
            if remark.launch_id == launch.id:
                await repos.remarks.delete(winch.id, remark.id)
        for repair in repairs:
            if repair.launch_id == launch.id:  # the work was still done, so it is kept
                await repos.repairs.save(winch.id, replace(repair, launch_id=None))
        await repos.days.delete_launch(winch.id, day.date, launch.id)
        if not launch.is_burn:
            await repos.winches.save_counters(winch.id, replace(winch.counters, **{launch.drum: launch.number - 1}))
