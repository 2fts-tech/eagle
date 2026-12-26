from datetime import date

from core.principal import Principal
from database.transaction import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import DayProgress
from domain.launch.entities import Drum
from domain.operator.schema import Person
from domain.repositories import Repos
from domain.winch.schema import (
    BroughtForwardInfoResponse,
    DrumNumbers,
    ExportLaunch,
    ExportLaunches,
    ExportRepair,
    ExportSignOn,
    WinchExport,
)


class WinchService:
    def __init__(self, tx: TransactionRunner[Repos]):
        self._tx = tx
        self._authz = AuthorizationService()

    async def export(self, principal: Principal, winch_id: int, day: date) -> WinchExport:
        return await self._tx.run(lambda repos: self._export(repos, principal, winch_id, day))

    async def brought_forward(self, principal: Principal, winch_id: int, day: date) -> BroughtForwardInfoResponse:
        return await self._tx.run(lambda repos: self._brought_forward(repos, principal, winch_id, day))

    async def _export(self, repos: Repos, principal: Principal, winch_id: int, day: date) -> WinchExport:
        winch = await self._authz.winch(repos, principal, winch_id)
        logs = await repos.day_logs.list_for_day(winch_id, day)
        launches = await repos.launches.list_for_day(winch_id, day)
        operators = await repos.operators.list_for_squadron(winch.squadron_id)
        names = {operator.service_no: operator.name for operator in operators}
        progress = DayProgress(logs)

        def person(service_no: str) -> Person:
            return Person(service_no=service_no, name=names.get(service_no, service_no))

        def on_drum(drum: Drum) -> list[ExportLaunch]:
            return [
                ExportLaunch(
                    number=launch.launch_number,
                    is_burn=launch.is_burn,
                    driver=person(launch.operator_sn),
                    remarks=launch.remarks,
                    repairs=[
                        ExportRepair(
                            text=repair.text,
                            worker=person(repair.worker_sn),
                            supervisor=person(repair.supervisor_sn),
                        )
                        for repair in launch.repairs
                    ],
                )
                for launch in launches
                if launch.drum == drum
            ]

        return WinchExport(
            squadron_id=winch.squadron_id,
            winch=winch,
            day=day,
            brought_forward=DrumNumbers(
                left=await repos.launches.last_number_before(winch_id, "left", day),
                right=await repos.launches.last_number_before(winch_id, "right", day),
            ),
            inspection_hours=progress.inspection and progress.inspection.hours,
            finish_hours=progress.finish and progress.finish.hours,
            inspected_by=progress.inspection and person(progress.inspection.operator_sn),
            cable_checked_by=progress.cable_check and person(progress.cable_check.operator_sn),
            sign_ons=[
                ExportSignOn(
                    operator=person(log.operator_sn),
                    trainee=person(log.trainee) if log.trainee else None,
                    signed_on_at=log.timestamp,
                )
                for log in logs
                if log.type == "sign_on"
            ],
            launches=ExportLaunches(left=on_drum("left"), right=on_drum("right")),
        )

    async def _brought_forward(
        self, repos: Repos, principal: Principal, winch_id: int, day: date
    ) -> BroughtForwardInfoResponse:
        await self._authz.winch(repos, principal, winch_id)
        return BroughtForwardInfoResponse(
            left=await repos.launches.last_number_before(winch_id, "left", day),
            right=await repos.launches.last_number_before(winch_id, "right", day),
            hours=await repos.day_logs.latest_hours(winch_id),
        )
