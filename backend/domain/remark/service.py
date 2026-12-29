from collections.abc import Callable
from datetime import datetime
from uuid import uuid4

from core.clock import utc_now
from core.errors import NotFound
from core.principal import Principal
from database.firestore import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import DayProgress
from domain.remark.entities import Remark
from domain.remark.schema import RemarkCreate
from domain.repositories import Repos


class RemarkService:
    def __init__(self, tx: TransactionRunner[Repos], now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._now = now
        self._authz = AuthorizationService()

    async def add(self, principal: Principal, winch_id: int, payload: RemarkCreate) -> Remark:
        """Reads the day in the same transaction as it saves, so a finish or an undo cannot slip in between."""
        remark_id = uuid4().hex  # made here so that it stays the same if the transaction runs again
        return await self._tx.run(lambda repos: self._add(repos, principal, winch_id, remark_id, payload))

    async def _add(
        self, repos: Repos, principal: Principal, winch_id: int, remark_id: str, payload: RemarkCreate
    ) -> Remark:
        winch = await self._authz.winch(repos, principal, winch_id)
        now = self._now()
        day = await repos.days.get(winch.id, now.date())
        DayProgress(day).require_under_way()
        if payload.launch_id is not None and payload.launch_id not in {launch.id for launch in day.launches}:
            raise NotFound("Launch not found")
        remark = Remark(
            id=remark_id,
            day=day.date,
            text=payload.text,
            launch_id=payload.launch_id,
            added_by=principal.operator_sn,
            added_at=now,
        )
        await repos.remarks.save(winch.id, remark)
        return remark
