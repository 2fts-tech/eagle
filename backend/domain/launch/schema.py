from datetime import datetime
from typing import Annotated, Literal
from pydantic import BaseModel, StringConstraints
from core.schemas import ORMModel, UtcDatetime
from domain.launch.entities import Launch

class LaunchCreate(BaseModel):
    squadron_id: str
    winch_id: int
    operator_sn: str
    drum: Literal["left", "right"]
    is_burn: bool = False

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]

class RemarkCreate(BaseModel):
    text: Text

class RepairCreate(RemarkCreate):
    worker_sn: str
    supervisor_sn: str

class LaunchRead(ORMModel):
    launch_id: int
    launch_number: int | None
    squadron_id: str
    winch_id: int
    drum: Literal["left", "right"]
    timestamp: datetime | None
    operator_sn: str

class RepairView(ORMModel):
    text: str
    worker_sn: str
    supervisor_sn: str

class LaunchView(BaseModel):
    """One launch as the app shows it. The ID is a string because Firestore's will be."""

    id: str
    number: int | None
    is_burn: bool
    launched_at: UtcDatetime
    driver_sn: str
    remarks: list[str]
    repairs: list[RepairView]

    @classmethod
    def of(cls, launch: Launch) -> "LaunchView":
        return cls(
            id=str(launch.launch_id),
            number=launch.launch_number,
            is_burn=launch.is_burn,
            launched_at=launch.timestamp,
            driver_sn=launch.operator_sn,
            remarks=launch.remarks,
            repairs=launch.repairs,
        )
