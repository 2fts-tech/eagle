from datetime import datetime
from pydantic import BaseModel
from domain.launch.entities import Drum, Launch

class LaunchCreate(BaseModel):
    drum: Drum
    is_burn: bool = False
    driver_sn: str

class LaunchView(BaseModel):
    """One launch as the app shows it."""

    id: str
    number: int | None
    is_burn: bool
    launched_at: datetime
    driver_sn: str

    @classmethod
    def of(cls, launch: Launch) -> "LaunchView":
        return cls(
            id=launch.id,
            number=launch.number,
            is_burn=launch.is_burn,
            launched_at=launch.launched_at,
            driver_sn=launch.operator_sn,
        )
