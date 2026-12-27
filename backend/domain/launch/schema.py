from datetime import datetime
from typing import Annotated
from pydantic import BaseModel, StringConstraints
from domain.launch.entities import Drum, Launch

class LaunchCreate(BaseModel):
    drum: Drum
    is_burn: bool = False
    driver_sn: str

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]

class RemarkCreate(BaseModel):
    text: Text

class RepairCreate(RemarkCreate):
    worker_sn: str
    supervisor_sn: str

class RepairView(BaseModel):
    text: str
    worker_sn: str
    supervisor_sn: str

class LaunchView(BaseModel):
    """One launch as the app shows it."""

    id: str
    number: int | None
    is_burn: bool
    launched_at: datetime
    driver_sn: str
    # Always empty until #156 saves them.
    remarks: list[str] = []
    repairs: list[RepairView] = []

    @classmethod
    def of(cls, launch: Launch) -> "LaunchView":
        return cls(
            id=launch.id,
            number=launch.number,
            is_burn=launch.is_burn,
            launched_at=launch.launched_at,
            driver_sn=launch.operator_sn,
        )
