from dataclasses import asdict
from datetime import date
from typing import Literal

from core.errors import NotFound
from core.principal import Principal
from database.transaction import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.repositories import Repos
from domain.winch.entities import Winch
from domain.winch.schema import BroughtForwardInfoResponse, WinchStatusRead


def _status(log_types: set[str]) -> Literal["default", "di_complete", "in_use", "day_finished"]:
    """The furthest step a winch has reached in its day."""
    if "finish_day" in log_types:
        return "day_finished"
    if "sign_on" in log_types:
        return "in_use"
    if "di" in log_types:
        return "di_complete"
    return "default"


class WinchService:
    def __init__(self, tx: TransactionRunner[Repos]):
        self._tx = tx
        self._authz = AuthorizationService()

    async def get(self, principal: Principal, winch_id: int) -> Winch:
        return await self._tx.run(lambda repos: self._authz.winch(repos, principal, winch_id))

    async def list_for_squadron(self, principal: Principal, squadron_id: str) -> list[Winch]:
        self._authz.require_squadron(principal, squadron_id)
        return await self._tx.run(lambda repos: self._list_for_squadron(repos, squadron_id))

    async def statuses_for_squadron(self, principal: Principal, squadron_id: str, day: date) -> list[WinchStatusRead]:
        self._authz.require_squadron(principal, squadron_id)
        return await self._tx.run(lambda repos: self._statuses(repos, squadron_id, day))

    async def brought_forward(self, principal: Principal, winch_id: int, day: date) -> BroughtForwardInfoResponse:
        return await self._tx.run(lambda repos: self._brought_forward(repos, principal, winch_id, day))

    async def _list_for_squadron(self, repos: Repos, squadron_id: str) -> list[Winch]:
        await self._require_squadron_exists(repos, squadron_id)
        winches = await repos.winches.list_for_squadron(squadron_id)
        if not winches:
            raise NotFound("Winches not found")
        return winches

    async def _statuses(self, repos: Repos, squadron_id: str, day: date) -> list[WinchStatusRead]:
        winches = await self._list_for_squadron(repos, squadron_id)
        logs = await repos.day_logs.list_for_squadron_day(squadron_id, day)
        return [
            WinchStatusRead(**asdict(winch), status=_status({log.type for log in logs if log.winch_id == winch.id}))
            for winch in winches
        ]

    async def _brought_forward(
        self, repos: Repos, principal: Principal, winch_id: int, day: date
    ) -> BroughtForwardInfoResponse:
        await self._authz.winch(repos, principal, winch_id)
        return BroughtForwardInfoResponse(
            left=await repos.launches.last_number_before(winch_id, "left", day),
            right=await repos.launches.last_number_before(winch_id, "right", day),
            hours=await repos.day_logs.latest_hours(winch_id),
        )

    async def _require_squadron_exists(self, repos: Repos, squadron_id: str) -> None:
        if not await repos.squadrons.exists(squadron_id):
            raise NotFound("Squadron not found")
