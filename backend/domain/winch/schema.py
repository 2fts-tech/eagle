from core.schemas import ORMModel
from pydantic import BaseModel
from typing import Literal

class WinchRead(ORMModel):
    id: int
    registration: str
    squadron_id: str

class WinchStatusRead(WinchRead):
    status: Literal["default", "di_complete", "in_use", "day_finished"]

class BroughtForwardInfoResponse(BaseModel):
    left: int | None
    right: int | None
    hours: float | None
