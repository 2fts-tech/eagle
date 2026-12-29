from collections.abc import Callable
from dataclasses import replace
from datetime import datetime

from core.clock import utc_now
from core.errors import Conflict, RuleViolation
from core.principal import Principal
from database.firestore import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import Day, DayProgress, Finish, Inspection, SignOn, Step
from domain.day_log.schema import FinishCreate, InspectionCreate, SignOnCreate
from domain.repositories import Repos
from domain.winch.entities import Counters, Winch
from domain.winch.schema import Today
from domain.winch.service import WinchService


class DayLogService:
    """The steps of a winch's day. Each reads the day in the same transaction as it saves, so two
    people cannot take the same step at once.

    Each then reads the day back in a second transaction, because a transaction cannot read what it saved.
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
        winch, now, day = await self._read_day(repos, principal, winch_id)
        if day:
            raise Conflict("The inspection has already been signed today.")

        corrected = {
            drum: number
            for drum, number in (("left", payload.left), ("right", payload.right))
            if number != getattr(winch.counters, drum)
        }
        await repos.days.create(Day(
            winch_id=winch.id,
            date=now.date(),
            squadron_id=winch.squadron_id,
            brought_forward=Counters(left=payload.left, right=payload.right, hours=winch.counters.hours),
            inspection=Inspection(
                service_no=principal.operator_sn, timestamp=now, hours=payload.hours, corrected=corrected,
            ),
            sign_ons=[],
            launches=[],
        ))
        await repos.winches.save_counters(
            winch.id, Counters(left=payload.left, right=payload.right, hours=payload.hours)
        )

    async def _sign_on(self, repos: Repos, principal: Principal, winch_id: int, payload: SignOnCreate) -> None:
        winch, now, day = await self._read_day(repos, principal, winch_id)
        self._require_under_way(day)
        if payload.trainee_sn is not None:
            trainee = await repos.users.get(payload.trainee_sn)
            if (
                trainee is None
                or trainee.squadron_id != winch.squadron_id
                or trainee.service_no == principal.operator_sn
            ):
                raise RuleViolation("The trainee must be another operator in this winch's squadron.")
        await repos.days.add_sign_on(winch.id, now.date(), SignOn(
            service_no=principal.operator_sn, timestamp=now, trainee=payload.trainee_sn,
        ))

    async def _sign_cable_check(self, repos: Repos, principal: Principal, winch_id: int) -> None:
        winch, now, day = await self._read_day(repos, principal, winch_id)
        if self._require_under_way(day).cable_check:
            raise Conflict("The cable check has already been signed today.")
        await repos.days.save_cable_check(winch.id, now.date(), Step(
            service_no=principal.operator_sn, timestamp=now,
        ))

    async def _finish(self, repos: Repos, principal: Principal, winch_id: int, payload: FinishCreate) -> None:
        winch, now, day = await self._read_day(repos, principal, winch_id)
        inspected = self._require_under_way(day).inspection.hours
        if payload.hours <= inspected:
            shown = str(inspected).removesuffix(".0")
            raise RuleViolation(f"Finish hours must be greater than the inspection's {shown}.")
        repairs = await repos.repairs.list_for_day(winch.id, day.date)
        if not all(repair.is_signed for repair in repairs):
            raise Conflict("Every repair must be signed by its worker and its supervisor, or deleted, first.")
        await repos.days.save_finish(winch.id, now.date(), Finish(
            service_no=principal.operator_sn, timestamp=now, hours=payload.hours,
        ))
        await repos.winches.save_counters(winch.id, replace(winch.counters, hours=payload.hours))

    async def _read_day(
        self, repos: Repos, principal: Principal, winch_id: int
    ) -> tuple[Winch, datetime, Day | None]:
        winch = await self._authz.winch(repos, principal, winch_id)
        now = self._now()
        return winch, now, await repos.days.get(winch.id, now.date())

    def _require_under_way(self, day: Day | None) -> DayProgress:
        progress = DayProgress(day)
        progress.require_under_way()
        return progress
