from datetime import date

from pydantic import BaseModel

from core.schemas import ORMModel, UtcDatetime
from domain.operator.schema import Person


class WinchRead(ORMModel):
    id: int
    registration: str


class BroughtForwardInfoResponse(BaseModel):
    left: int | None
    right: int | None
    hours: float | None


class DrumNumbers(BaseModel):
    left: int | None
    right: int | None


class ExportSignOn(BaseModel):
    operator: Person
    trainee: Person | None
    signed_on_at: UtcDatetime


class ExportRepair(BaseModel):
    text: str
    worker: Person
    supervisor: Person


class ExportLaunch(BaseModel):
    number: int | None
    is_burn: bool
    driver: Person
    remarks: list[str]
    repairs: list[ExportRepair]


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
