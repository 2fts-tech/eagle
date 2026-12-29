from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

from core.schemas import ORMModel

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class RemarkCreate(BaseModel):
    text: Text
    launch_id: str | None


class RemarkView(ORMModel):
    id: str
    text: str
    launch_id: str | None
    added_at: datetime
