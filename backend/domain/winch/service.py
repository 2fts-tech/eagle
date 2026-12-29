from collections.abc import Callable
from dataclasses import asdict
from datetime import date, datetime

from core.clock import utc_now
from core.principal import Principal
from database.firestore import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import Day, DayProgress
from domain.launch.entities import Drum
from domain.launch.schema import LaunchView
from domain.remark.schema import RemarkView
from domain.repair.schema import RepairView
from domain.repositories import Repos
from domain.user.people import find_people
from domain.winch.schema import (
    BroughtForward,
    DrumNumbers,
    ExportLaunch,
    ExportLaunches,
    ExportSignOn,
    SignedOn,
    Today,
    TodayLaunches,
    WinchExport,
)


class WinchService:
    def __init__(self, tx: TransactionRunner[Repos], now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._now = now
        self._authz = AuthorizationService()

    async def export(self, principal: Principal, winch_id: int, day: date) -> WinchExport:
        return await self._tx.read(lambda repos: self._export(repos, principal, winch_id, day))

    async def today(self, principal: Principal, winch_id: int) -> Today:
        return await self._tx.read(lambda repos: self._today(repos, principal, winch_id))

    async def _export(self, repos: Repos, principal: Principal, winch_id: int, wanted: date) -> WinchExport:
        winch = await self._authz.winch(repos, principal, winch_id)
        day = await repos.days.get(winch_id, wanted)
        progress = DayProgress(day)
        inspection, cable_check, finish = progress.inspection, progress.cable_check, progress.finish
        sign_ons = day.sign_ons if day else []
        launches = day.launches if day else []
        person = await find_people(repos, winch.squadron_id, [
            inspection and inspection.service_no,
            cable_check and cable_check.service_no,
            *(sign_on.service_no for sign_on in sign_ons),
            *(sign_on.trainee for sign_on in sign_ons),
            *(launch.operator_sn for launch in launches),
        ])

        def on_drum(drum: Drum) -> list[ExportLaunch]:
            return [
                ExportLaunch(
                    id=launch.id,
                    number=launch.number,
                    is_burn=launch.is_burn,
                    launched_at=launch.launched_at,
                    driver=person(launch.operator_sn),
                )
                for launch in launches
                if launch.drum == drum
            ]

        return WinchExport(
            squadron_id=winch.squadron_id,
            winch=winch,
            day=wanted,
            brought_forward=DrumNumbers(
                left=day.brought_forward.left if day else None,
                right=day.brought_forward.right if day else None,
            ),
            inspection_hours=inspection and inspection.hours,
            finish_hours=finish and finish.hours,
            inspected_by=inspection and person(inspection.service_no),
            cable_checked_by=cable_check and person(cable_check.service_no),
            sign_ons=[
                ExportSignOn(
                    operator=person(sign_on.service_no),
                    trainee=person(sign_on.trainee),
                    signed_on_at=sign_on.timestamp,
                )
                for sign_on in sign_ons
            ],
            launches=ExportLaunches(left=on_drum("left"), right=on_drum("right")),
            remarks=await self._remarks(repos, day),
        )

    async def _today(self, repos: Repos, principal: Principal, winch_id: int) -> Today:
        winch = await self._authz.winch(repos, principal, winch_id)
        today = self._now().date()
        day = await repos.days.get(winch_id, today)
        progress = DayProgress(day)
        sign_on = progress.sign_on
        repairs = await repos.repairs.list_for_day(winch_id, today) if day else []
        person = await find_people(repos, winch.squadron_id, [
            sign_on and sign_on.service_no,
            *(service_no for repair in repairs for service_no in repair.signers),
        ])

        def on_drum(drum: Drum) -> list[LaunchView]:
            return [LaunchView.of(launch) for launch in day.launches if launch.drum == drum] if day else []

        return Today(
            winch=winch,
            day=today,
            stage=progress.stage_for(principal.operator_sn),
            brought_forward=BroughtForward(**asdict(day.brought_forward if day else winch.counters)),
            inspection_hours=progress.inspection and progress.inspection.hours,
            finish_hours=progress.finish and progress.finish.hours,
            cable_check_signed=progress.cable_check is not None,
            signed_on=sign_on and SignedOn(operator=person(sign_on.service_no), trainee_sn=sign_on.trainee),
            launches=TodayLaunches(left=on_drum("left"), right=on_drum("right")),
            remarks=await self._remarks(repos, day),
            repairs=[RepairView.of(repair, person, principal.operator_sn) for repair in repairs],
        )

    async def _remarks(self, repos: Repos, day: Day | None) -> list[RemarkView]:
        """A day has to exist before it can have any."""
        remarks = await repos.remarks.list_for_day(day.winch_id, day.date) if day else []
        return [RemarkView.model_validate(remark) for remark in remarks]
