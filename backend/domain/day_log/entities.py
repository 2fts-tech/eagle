from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

WinchStatus = Literal["default", "di_complete", "in_use", "day_finished"]


@dataclass(frozen=True)
class NewDayLog:
    squadron_id: str
    winch_id: int
    type: str
    timestamp: datetime | None
    operator_sn: str
    trainee: str | None
    hours: float | None


@dataclass(frozen=True)
class DayLog(NewDayLog):
    """A saved day log."""

    id: int


class DayProgress:
    """How far one winch has got in one day, worked out from that day's logs.

    The screen the app shows and the rules the API enforces both come from here.
    """

    def __init__(self, logs: Iterable[DayLog]):
        latest = {log.type: log for log in sorted(logs, key=lambda log: (log.timestamp, log.id))}
        self.inspection = latest.get("di")
        self.sign_on = latest.get("sign_on")
        self.cable_check = latest.get("cable_check")
        self.finish = latest.get("finish_day")

    @property
    def status(self) -> WinchStatus:
        """The furthest step reached, for the winch picker."""
        if self.finish:
            return "day_finished"
        if self.sign_on:
            return "in_use"
        if self.inspection:
            return "di_complete"
        return "default"
