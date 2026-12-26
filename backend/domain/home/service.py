from collections.abc import Callable
from datetime import datetime

from core.clock import utc_now
from core.principal import Principal
from database.transaction import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import DayProgress
from domain.home.schema import Home, HomeWinch
from domain.repositories import Repos


class HomeService:
    def __init__(self, tx: TransactionRunner[Repos], now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._now = now
        self._authz = AuthorizationService()

    async def get(self, principal: Principal) -> Home:
        """The signed-in operator, and how far each of their squadron's winches has got today."""
        return await self._tx.run(lambda repos: self._get(repos, principal))

    async def _get(self, repos: Repos, principal: Principal) -> Home:
        operator = await self._authz.operator(repos, principal, principal.operator_sn)
        winches = await repos.winches.list_for_squadron(operator.squadron_id)
        logs = await repos.day_logs.list_for_squadron_day(operator.squadron_id, self._now().date())
        return Home(operator=operator, winches=[
            HomeWinch(
                id=winch.id,
                registration=winch.registration,
                status=DayProgress(log for log in logs if log.winch_id == winch.id).status,
            )
            for winch in winches
        ])
