from datetime import datetime
from pydantic import BaseModel
from domain.launch.entities import Drum, Launch
from domain.remark.schema import Text

class LaunchCreate(BaseModel):
    drum: Drum
    is_burn: bool = False
    driver_sn: str

class RepairCreate(BaseModel):
    text: Text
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
    # Always empty until #176 saves them.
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
