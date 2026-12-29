from dataclasses import dataclass
from datetime import date, datetime


@dataclass(frozen=True, kw_only=True)
class Remark:
    id: str
    day: date
    text: str
    launch_id: str | None  # None if it is not about one launch
    added_by: str
    added_at: datetime
