from datetime import date

from core.principal import Principal
from database.transaction import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.repositories import Repos
from domain.winch.entities import Winch
from domain.winch.schema import BroughtForwardInfoResponse


class WinchService:
    def __init__(self, tx: TransactionRunner[Repos]):
        self._tx = tx
        self._authz = AuthorizationService()

    async def get(self, principal: Principal, winch_id: int) -> Winch:
        return await self._tx.run(lambda repos: self._authz.winch(repos, principal, winch_id))

    async def brought_forward(self, principal: Principal, winch_id: int, day: date) -> BroughtForwardInfoResponse:
        return await self._tx.run(lambda repos: self._brought_forward(repos, principal, winch_id, day))

    async def _brought_forward(
        self, repos: Repos, principal: Principal, winch_id: int, day: date
    ) -> BroughtForwardInfoResponse:
        await self._authz.winch(repos, principal, winch_id)
        return BroughtForwardInfoResponse(
            left=await repos.launches.last_number_before(winch_id, "left", day),
            right=await repos.launches.last_number_before(winch_id, "right", day),
            hours=await repos.day_logs.latest_hours(winch_id),
        )
