from core.schemas import ORMModel
from pydantic import BaseModel

class WinchRead(ORMModel):
    id: int
    registration: str
    squadron_id: str

class BroughtForwardInfoResponse(BaseModel):
    left: int | None
    right: int | None
    hours: float | None
