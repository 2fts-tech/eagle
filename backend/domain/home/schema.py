from pydantic import BaseModel

from domain.day_log.entities import WinchStatus
from domain.user.schema import UserRead


class HomeWinch(BaseModel):
    id: int
    registration: str
    status: WinchStatus


class Home(BaseModel):
    operator: UserRead
    winches: list[HomeWinch]
