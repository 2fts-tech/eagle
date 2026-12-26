from collections.abc import Callable
from datetime import datetime, time, timedelta

from core.clock import utc_now
from core.errors import Conflict, RuleViolation
from core.principal import Principal
from database.transaction import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import DayProgress, NewDayLog
from domain.day_log.schema import FinishCreate, InspectionCreate, SignOnCreate
from domain.launch.entities import NewLaunch
from domain.repositories import Repos
from domain.winch.entities import Winch
from domain.winch.schema import Today
from domain.winch.service import WinchService


class DayLogService:
    """The steps of a winch's day. Each locks the winch first, so two people cannot take the same step at once.

    Each saves in one transaction and reads the day back in a second, because the first saves last.
    """

    def __init__(self, tx: TransactionRunner[Repos], winches: WinchService, now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._winches = winches
        self._now = now
        self._authz = AuthorizationService()

    async def sign_inspection(self, principal: Principal, winch_id: int, payload: InspectionCreate) -> Today:
        """Also corrects each drum whose number is not the one brought forward."""
        await self._tx.run(lambda repos: self._sign_inspection(repos, principal, winch_id, payload))
        return await self._winches.today(principal, winch_id)

    async def sign_on(self, principal: Principal, winch_id: int, payload: SignOnCreate) -> Today:
        await self._tx.run(lambda repos: self._sign_on(repos, principal, winch_id, payload))
        return await self._winches.today(principal, winch_id)

    async def sign_cable_check(self, principal: Principal, winch_id: int) -> Today:
        await self._tx.run(lambda repos: self._sign_cable_check(repos, principal, winch_id))
        return await self._winches.today(principal, winch_id)

    async def finish(self, principal: Principal, winch_id: int, payload: FinishCreate) -> Today:
        await self._tx.run(lambda repos: self._finish(repos, principal, winch_id, payload))
        return await self._winches.today(principal, winch_id)

    async def _sign_inspection(
        self, repos: Repos, principal: Principal, winch_id: int, payload: InspectionCreate
    ) -> None:
        winch, now, progress = await self._lock_day(repos, principal, winch_id)
        if progress.inspection:
            raise Conflict("The inspection has already been signed today.")
        corrected = [
            (drum, number)
            for drum, number in (("left", payload.left), ("right", payload.right))
            if number != await repos.launches.last_number_before(winch.id, drum, now.date())
        ]

        await self._save(repos, principal, winch, now, "di", hours=payload.hours)
        # Dated just before today, so it counts as brought forward and not as one of today's launches.
        last_night = datetime.combine(now.date(), time.min) - timedelta(seconds=1)
        for drum, number in corrected:
            await repos.launches.add(NewLaunch(
                launch_number=number,
                squadron_id=winch.squadron_id,
                winch_id=winch.id,
                drum=drum,
                timestamp=last_night,
                operator_sn=principal.operator_sn,
                remarks=["corrected brought forward"],
            ))

    async def _sign_on(self, repos: Repos, principal: Principal, winch_id: int, payload: SignOnCreate) -> None:
        winch, now, progress = await self._lock_day(repos, principal, winch_id)
        self._require_under_way(progress)
        trainee_sn = payload.trainee_sn
        if trainee_sn is not None:
            trainee = await repos.operators.get(trainee_sn)
            if (
                trainee is None
                or trainee.squadron_id != winch.squadron_id
                or trainee.service_no == principal.operator_sn
            ):
                raise RuleViolation("The trainee must be another operator in this winch's squadron.")
            trainee_sn = trainee.service_no
        await self._save(repos, principal, winch, now, "sign_on", trainee=trainee_sn)

    async def _sign_cable_check(self, repos: Repos, principal: Principal, winch_id: int) -> None:
        winch, now, progress = await self._lock_day(repos, principal, winch_id)
        self._require_under_way(progress)
        if progress.cable_check:
            raise Conflict("The cable check has already been signed today.")
        await self._save(repos, principal, winch, now, "cable_check")

    async def _finish(self, repos: Repos, principal: Principal, winch_id: int, payload: FinishCreate) -> None:
        winch, now, progress = await self._lock_day(repos, principal, winch_id)
        self._require_under_way(progress)
        inspected = progress.inspection.hours or 0.0
        if payload.hours <= inspected:
            shown = str(inspected).removesuffix(".0")
            raise RuleViolation(f"Finish hours must be greater than the inspection's {shown}.")
        await self._save(repos, principal, winch, now, "finish_day", hours=payload.hours)

    async def _lock_day(
        self, repos: Repos, principal: Principal, winch_id: int
    ) -> tuple[Winch, datetime, DayProgress]:
        winch = await self._authz.lock_winch(repos, principal, winch_id)
        now = self._now()
        return winch, now, DayProgress(await repos.day_logs.list_for_day(winch.id, now.date()))

    def _require_under_way(self, progress: DayProgress) -> None:
        if not progress.inspection:
            raise Conflict("Today's inspection has not been signed yet.")
        if progress.finish:
            raise Conflict("The day has already been finished.")

    async def _save(
        self,
        repos: Repos,
        principal: Principal,
        winch: Winch,
        now: datetime,
        log_type: str,
        trainee: str | None = None,
        hours: float | None = None,
    ) -> None:
        await repos.day_logs.add(NewDayLog(
            squadron_id=winch.squadron_id,
            winch_id=winch.id,
            type=log_type,
            timestamp=now,
            operator_sn=principal.operator_sn,
            trainee=trainee,
            hours=hours,
        ))
