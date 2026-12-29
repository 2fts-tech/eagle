from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, StringConstraints

from core.schemas import ORMModel

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class RemarkCreate(BaseModel):
    id: UUID  # made by the app, so that sending a remark again after a lost reply does not save it twice
    text: Text
    launch_id: str | None


class RemarkView(ORMModel):
    id: str
    text: str
    launch_id: str | None
    added_at: datetime
