from datetime import date, datetime

from pydantic import BaseModel

from core.schemas import ORMModel
from domain.day_log.entities import Stage
from domain.launch.schema import LaunchView
from domain.remark.schema import RemarkView
from domain.repair.schema import RepairView
from domain.user.schema import Person


class WinchRead(ORMModel):
    id: int
    registration: str


class DrumNumbers(BaseModel):
    left: int | None
    right: int | None


class BroughtForward(DrumNumbers):
    hours: float | None


class SignedOn(BaseModel):
    operator: Person
    trainee_sn: str | None  # never with a name, which the app must not show


class TodayLaunches(BaseModel):
    left: list[LaunchView]
    right: list[LaunchView]


class Today(BaseModel):
    """Everything a winch tab shows, and which screen to show it on."""

    winch: WinchRead
    day: date
    stage: Stage
    brought_forward: BroughtForward
    inspection_hours: float | None
    finish_hours: float | None
    cable_check_signed: bool
    signed_on: SignedOn | None
    launches: TodayLaunches
    remarks: list[RemarkView]
    repairs: list[RepairView]


class ExportSignOn(BaseModel):
    operator: Person
    trainee: Person | None
    signed_on_at: datetime


class ExportRepair(BaseModel):
    text: str
    worker: Person
    supervisor: Person


class ExportLaunch(BaseModel):
    id: str
    number: int | None
    is_burn: bool
    launched_at: datetime
    driver: Person
    # Always empty until #187 fills them.
    repairs: list[ExportRepair] = []


class ExportLaunches(BaseModel):
    left: list[ExportLaunch]
    right: list[ExportLaunch]


class WinchExport(BaseModel):
    """Everything the winch log spreadsheet shows for one winch and day."""

    squadron_id: str
    winch: WinchRead
    day: date
    brought_forward: DrumNumbers
    inspection_hours: float | None
    finish_hours: float | None
    inspected_by: Person | None
    cable_checked_by: Person | None
    sign_ons: list[ExportSignOn]
    launches: ExportLaunches
    remarks: list[RemarkView]
