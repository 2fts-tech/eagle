from datetime import datetime
from typing import Annotated, Literal
from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator
from core.schemas import ORMModel, UtcDatetime
from domain.launch.entities import Launch

class LaunchCreate(BaseModel):
    squadron_id: str
    winch_id: int
    operator_sn: str
    drum: Literal["left", "right"]
    is_burn: bool = False

class LaunchCorrectionCreate(BaseModel):
    winch_id: int = Field(ge=1)
    squadron_id: str | None = None
    operator_sn: str | None = None
    left: int | None = None
    right: int | None = None

    @field_validator("left", "right")
    @classmethod
    def validate_non_negative(cls, v: int | None) -> int | None:
        if v is not None:
            if v < 0:
                raise ValueError("Drum correction value must be non-negative (>= 0)")
            if v > 2147483647:
                raise ValueError("Drum correction value must be <= 2147483647")
        return v

    @model_validator(mode="after")
    def validate_at_least_one_drum(self) -> "LaunchCorrectionCreate":
        if self.left is None and self.right is None:
            raise ValueError("At least one drum correction (left or right) must be specified")
        return self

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
