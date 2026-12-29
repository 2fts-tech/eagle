from collections.abc import Callable
from dataclasses import replace
from datetime import datetime

from core.clock import utc_now
from core.errors import Conflict, Forbidden, NotFound, RuleViolation
from core.principal import Principal
from database.firestore import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import DayProgress, Step
from domain.repair.entities import Repair, Role
from domain.repair.schema import RepairCreate, RepairDetail, RepairLaunch, RepairView
from domain.repositories import Repos
from domain.user.people import find_people
from domain.winch.entities import Winch


class RepairService:
    def __init__(self, tx: TransactionRunner[Repos], now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._now = now
        self._authz = AuthorizationService()

    async def add(self, principal: Principal, winch_id: int, payload: RepairCreate) -> RepairView:
        """Reads the day in the same transaction as it saves, so a finish or an undo cannot slip in between."""
        return await self._tx.run(lambda repos: self._add(repos, principal, winch_id, payload))

    async def get(self, principal: Principal, winch_id: int, repair_id: str) -> RepairDetail:
        return await self._tx.read(lambda repos: self._get(repos, principal, winch_id, repair_id))

    async def sign(self, principal: Principal, winch_id: int, repair_id: str, role: Role) -> RepairView:
        """Can be done at any time, as long as nobody else has signed as that role."""
        return await self._tx.run(lambda repos: self._sign(repos, principal, winch_id, repair_id, role))

    async def delete(self, principal: Principal, winch_id: int, repair_id: str) -> None:
        await self._tx.run(lambda repos: self._delete(repos, principal, winch_id, repair_id))

    async def _add(self, repos: Repos, principal: Principal, winch_id: int, payload: RepairCreate) -> RepairView:
        winch = await self._authz.winch(repos, principal, winch_id)
        saved = await repos.repairs.get(winch.id, str(payload.id))
        if saved:  # already, but the reply was lost
            return await self._view(repos, principal, winch, saved)
        now = self._now()
        day = await repos.days.get(winch.id, now.date())
        DayProgress(day).require_under_way()
        if payload.launch_id is not None and payload.launch_id not in {launch.id for launch in day.launches}:
            raise NotFound("Launch not found")
        signature = Step(service_no=principal.operator_sn, timestamp=now)
        return await self._save(repos, principal, winch, Repair(
            id=str(payload.id),
            day=day.date,
            text=payload.text,
            launch_id=payload.launch_id,
            added_by=principal.operator_sn,
            added_at=now,
            **({payload.signing_as: signature} if payload.signing_as else {}),
        ))

    async def _get(self, repos: Repos, principal: Principal, winch_id: int, repair_id: str) -> RepairDetail:
        winch = await self._authz.winch(repos, principal, winch_id)
        repair = await self._find(repos, winch, repair_id)
        day = await repos.days.get(winch.id, repair.day)
        launch = next((launch for launch in day.launches if launch.id == repair.launch_id), None)
        person = await find_people(repos, winch.squadron_id, [repair.added_by, *repair.signers])
        return RepairDetail.of(
            repair,
            person,
            principal.operator_sn,
            registration=winch.registration,
            day=repair.day,
            added_by=person(repair.added_by),
            launch=launch and RepairLaunch(drum=launch.drum, number=launch.number),
        )

    async def _sign(
        self, repos: Repos, principal: Principal, winch_id: int, repair_id: str, role: Role
    ) -> RepairView:
        winch = await self._authz.winch(repos, principal, winch_id)
        repair = await self._find(repos, winch, repair_id)
        signed = getattr(repair, role)
        if signed and signed.service_no == principal.operator_sn:  # already, but the reply was lost
            return await self._view(repos, principal, winch, repair)
        if signed:
            raise Conflict(f"Someone else has already signed as the {role}.")
        if principal.operator_sn in repair.signers:
            other = "worker" if role == "supervisor" else "supervisor"
            raise RuleViolation(f"You signed as the {other}, so someone else must be the {role}.")
        signature = Step(service_no=principal.operator_sn, timestamp=self._now())
        return await self._save(repos, principal, winch, replace(repair, **{role: signature}))

    async def _delete(self, repos: Repos, principal: Principal, winch_id: int, repair_id: str) -> None:
        winch = await self._authz.winch(repos, principal, winch_id)
        repair = await self._find(repos, winch, repair_id)
        if repair.added_by != principal.operator_sn:
            raise Forbidden("Only the person who added a repair can delete it.")
        if repair.has_other_signer(principal.operator_sn):
            raise Conflict("Someone else has signed this repair, so it cannot be deleted.")
        await repos.repairs.delete(winch.id, repair.id)

    async def _find(self, repos: Repos, winch: Winch, repair_id: str) -> Repair:
        repair = await repos.repairs.get(winch.id, repair_id)
        if repair is None:
            raise NotFound("Repair not found")
        return repair

    async def _save(self, repos: Repos, principal: Principal, winch: Winch, repair: Repair) -> RepairView:
        view = await self._view(repos, principal, winch, repair)  # first, because the database refuses a read after a write
        await repos.repairs.save(winch.id, repair)
        return view

    async def _view(self, repos: Repos, principal: Principal, winch: Winch, repair: Repair) -> RepairView:
        return RepairView.of(
            repair, await find_people(repos, winch.squadron_id, repair.signers), principal.operator_sn,
        )
