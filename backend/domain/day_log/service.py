from collections.abc import Callable
from datetime import date, datetime

from core.clock import utc_now
from core.errors import Forbidden
from core.principal import Principal
from database.transaction import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import DayLog, NewDayLog
from domain.day_log.schema import DayLogCreate
from domain.repositories import Repos


class DayLogService:
    def __init__(self, tx: TransactionRunner[Repos], now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._now = now
        self._authz = AuthorizationService()

    async def create(self, principal: Principal, winch_id: int, payload: DayLogCreate) -> DayLog:
        return await self._tx.run(lambda repos: self._create(repos, principal, winch_id, payload))

    async def list_for_day(self, principal: Principal, winch_id: int, day: date) -> list[DayLog]:
        return await self._tx.run(lambda repos: self._list_for_day(repos, principal, winch_id, day))

    async def _create(self, repos: Repos, principal: Principal, winch_id: int, payload: DayLogCreate) -> DayLog:
        winch = await self._authz.winch(repos, principal, winch_id)
        operator = await self._authz.operator(repos, principal, payload.operator_sn)
        if payload.squadron_id != winch.squadron_id or operator.squadron_id != winch.squadron_id:
            raise Forbidden("Day-log squadron and operator must match the authorized winch")
        return await repos.day_logs.add(
            NewDayLog(**payload.model_dump(), winch_id=winch_id, timestamp=self._now())
        )

    async def _list_for_day(self, repos: Repos, principal: Principal, winch_id: int, day: date) -> list[DayLog]:
        await self._authz.winch(repos, principal, winch_id)
        return await repos.day_logs.list_for_day(winch_id, day)
