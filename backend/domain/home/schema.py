from pydantic import BaseModel

from domain.day_log.entities import WinchStatus
from domain.operator.schema import OperatorRead


class HomeWinch(BaseModel):
    id: int
    registration: str
    status: WinchStatus


class Home(BaseModel):
    operator: OperatorRead
    winches: list[HomeWinch]
