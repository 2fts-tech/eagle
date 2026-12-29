from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Literal

from core.errors import Conflict
from domain.launch.entities import Drum, Launch
from domain.winch.entities import Counters

WinchStatus = Literal["default", "di_complete", "in_use", "day_finished"]
Stage = Literal["inspection", "sign_on", "launch", "finished"]


@dataclass(frozen=True, kw_only=True)
class Step:
    """Who took a step of the day, and when. A cable check needs nothing more."""

    service_no: str
    timestamp: datetime


@dataclass(frozen=True, kw_only=True)
class Inspection(Step):
    hours: float
    corrected: dict[Drum, int] = field(default_factory=dict)  # the new number of each drum that was wrong


@dataclass(frozen=True, kw_only=True)
class SignOn(Step):
    trainee: str | None = None


@dataclass(frozen=True, kw_only=True)
class Finish(Step):
    hours: float


@dataclass(frozen=True, kw_only=True)
class Day:
    """Everything recorded on one winch in one day. The inspection creates it."""

    winch_id: int
    date: date
    squadron_id: str
    brought_forward: Counters
    inspection: Inspection | None = None
    sign_ons: list[SignOn]  # in the order they were saved
    cable_check: Step | None = None
    finish_day: Finish | None = None
    launches: list[Launch]  # in the order they were saved


class DayProgress:
    """How far one winch has got in one day, worked out from the steps taken.

    The screen the app shows and the rules the API enforces both come from here.
    """

    def __init__(self, day: Day | None):
        self.inspection = day.inspection if day else None
        self.sign_on = day.sign_ons[-1] if day and day.sign_ons else None
        self.cable_check = day.cable_check if day else None
        self.finish = day.finish_day if day else None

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

    def require_under_way(self) -> None:
        """Refuse anything that can only happen between the inspection and the finish."""
        if not self.inspection:
            raise Conflict("Today's inspection has not been signed yet.")
        if self.finish:
            raise Conflict("The day has already been finished.")

    def stage_for(self, operator_sn: str | None) -> Stage:
        """The screen this operator should see. Anyone but the operator signed on has to sign on first."""
        if self.finish:
            return "finished"
        if self.inspection is None:
            return "inspection"
        if self.sign_on is None or self.sign_on.service_no != operator_sn:
            return "sign_on"
        return "launch"
