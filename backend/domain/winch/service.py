from collections.abc import Callable
from datetime import date, datetime

from core.clock import utc_now
from core.principal import Principal
from database.transaction import TransactionRunner
from domain.auth.service import AuthorizationService
from domain.day_log.entities import DayProgress
from domain.launch.entities import Drum
from domain.launch.schema import LaunchView
from domain.operator.entities import Operator
from domain.operator.schema import Person
from domain.repositories import Repos
from domain.winch.schema import (
    BroughtForward,
    DrumNumbers,
    ExportLaunch,
    ExportLaunches,
    ExportRepair,
    ExportSignOn,
    SignedOn,
    Today,
    TodayLaunches,
    WinchExport,
)


def _find_people(operators: list[Operator]) -> Callable[[str], Person]:
    """Look people up by service number. Anyone who has left the squadron is named by theirs."""
    names = {operator.service_no: operator.name for operator in operators}
    return lambda service_no: Person(service_no=service_no, name=names.get(service_no, service_no))


class WinchService:
    def __init__(self, tx: TransactionRunner[Repos], now: Callable[[], datetime] = utc_now):
        self._tx = tx
        self._now = now
        self._authz = AuthorizationService()

    async def export(self, principal: Principal, winch_id: int, day: date) -> WinchExport:
        return await self._tx.run(lambda repos: self._export(repos, principal, winch_id, day))

    async def today(self, principal: Principal, winch_id: int) -> Today:
        return await self._tx.run(lambda repos: self._today(repos, principal, winch_id))

    async def _export(self, repos: Repos, principal: Principal, winch_id: int, day: date) -> WinchExport:
        winch = await self._authz.winch(repos, principal, winch_id)
        logs = await repos.day_logs.list_for_day(winch_id, day)
        launches = await repos.launches.list_for_day(winch_id, day)
        person = _find_people(await repos.operators.list_for_squadron(winch.squadron_id))
        progress = DayProgress(logs)
        if progress.finish:
            # Only the next inspection's corrections can be dated after the finish, and they are not launches.
            launches = [launch for launch in launches if launch.timestamp <= progress.finish.timestamp]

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

    async def _today(self, repos: Repos, principal: Principal, winch_id: int) -> Today:
        winch = await self._authz.winch(repos, principal, winch_id)
        day = self._now().date()
        progress = DayProgress(await repos.day_logs.list_for_day(winch_id, day))
        launches = await repos.launches.list_for_day(winch_id, day)
        crew = await repos.operators.list_for_squadron(winch.squadron_id)
        person = _find_people(crew)
        sign_on = progress.sign_on

        def on_drum(drum: Drum) -> list[LaunchView]:
            return [LaunchView.of(launch) for launch in launches if launch.drum == drum]

        return Today(
            winch=winch,
            day=day,
            stage=progress.stage_for(principal.operator_sn),
            brought_forward=BroughtForward(
                left=await repos.launches.last_number_before(winch_id, "left", day),
                right=await repos.launches.last_number_before(winch_id, "right", day),
                hours=await repos.day_logs.latest_hours_before(winch_id, day),
            ),
            inspection_hours=progress.inspection and progress.inspection.hours,
            finish_hours=progress.finish and progress.finish.hours,
            cable_check_signed=progress.cable_check is not None,
            signed_on=sign_on and SignedOn(
                operator=person(sign_on.operator_sn), trainee=person(sign_on.trainee) if sign_on.trainee else None
            ),
            crew=crew,
            launches=TodayLaunches(left=on_drum("left"), right=on_drum("right")),
        )
