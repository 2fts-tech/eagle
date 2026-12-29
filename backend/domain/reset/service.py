import os
from collections.abc import Callable
from datetime import datetime, timedelta

from core.clock import utc_now
from core.errors import NotFound
from core.principal import Principal
from database.firestore import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import Day, Finish
from domain.launch.entities import Launch
from domain.repositories import Repos
from domain.winch.entities import Counters

SQUADRON_ID = "testvgs"
WINCH_HOURS = {101: 315.6, 102: 285.1}
LAUNCH_NUMBERS = {"left": 3156, "right": 3142}


class ResetService:
    """Puts the test squadron back to a known state, as if yesterday was its last finished day."""

    def __init__(self, tx: TransactionRunner[Repos], now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._now = now
        self._authz = AuthorizationService()

    async def reset(self, principal: Principal) -> dict[str, object]:
        self._authz.require_admin(principal)
        if os.getenv("ENVIRONMENT", "").lower() not in {"local", "preview"}:
            raise NotFound("Development reset is unavailable")
        finished_at = self._now() - timedelta(days=1)
        await self._tx.run(lambda repos: self._reset(repos, principal.operator_sn, finished_at))
        return {
            "squadron_id": SQUADRON_ID,
            "winches_reset": len(WINCH_HOURS),
            "finish_day": finished_at.date().isoformat(),
            "launches_created": len(WINCH_HOURS) * len(LAUNCH_NUMBERS),
        }

    async def _reset(self, repos: Repos, operator_sn: str, finished_at: datetime) -> None:
        old_days, old_remarks, old_repairs = {}, {}, {}
        for winch_id in WINCH_HOURS:
            winch = await repos.winches.get(winch_id)
            if winch is None or winch.squadron_id != SQUADRON_ID:
                raise NotFound("Winch not found")
            old_days[winch_id] = await repos.days.list_dates(winch_id)
            old_remarks[winch_id] = [
                remark for day in old_days[winch_id] for remark in await repos.remarks.list_for_day(winch_id, day)
            ]
            old_repairs[winch_id] = [
                repair for day in old_days[winch_id] for repair in await repos.repairs.list_for_day(winch_id, day)
            ]

        for winch_id, hours in WINCH_HOURS.items():
            for old_day in old_days[winch_id]:
                await repos.days.delete(winch_id, old_day)
            for remark in old_remarks[winch_id]:
                await repos.remarks.delete(winch_id, remark.id)
            for repair in old_repairs[winch_id]:
                await repos.repairs.delete(winch_id, repair.id)
            await repos.days.create(Day(
                winch_id=winch_id,
                date=finished_at.date(),
                squadron_id=SQUADRON_ID,
                brought_forward=Counters(**{drum: number - 1 for drum, number in LAUNCH_NUMBERS.items()}),
                sign_ons=[],
                finish_day=Finish(service_no=operator_sn, timestamp=finished_at, hours=hours),
                launches=[
                    Launch(id=drum, number=number, drum=drum, launched_at=finished_at,
                           operator_sn=operator_sn)
                    for drum, number in LAUNCH_NUMBERS.items()
                ],
            ))
            await repos.winches.save_counters(winch_id, Counters(**LAUNCH_NUMBERS, hours=hours))
