from collections.abc import Callable
from datetime import datetime

from core.clock import utc_now
from core.principal import Principal
from database.firestore import TransactionRunner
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
        """The signed-in user, and how far each of their squadron's winches has got today."""
        return await self._tx.read(lambda repos: self._get(repos, principal))

    async def _get(self, repos: Repos, principal: Principal) -> Home:
        user = await self._authz.user(repos, principal, principal.operator_sn)
        winches = await repos.winches.list_for_squadron(user.squadron_id)
        days = await repos.days.list_for_winches([winch.id for winch in winches], self._now().date())
        today = {day.winch_id: day for day in days}
        return Home(operator=user, winches=[
            HomeWinch(
                id=winch.id,
                registration=winch.registration,
                status=DayProgress(today.get(winch.id)).status,
            )
            for winch in winches
        ])
