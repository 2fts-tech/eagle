from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal

from domain.day_log.entities import Step

Role = Literal["worker", "supervisor"]


@dataclass(frozen=True, kw_only=True)
class Repair:
    id: str
    day: date
    text: str
    launch_id: str | None  # None if it is not about one launch, or that launch was undone
    added_by: str
    added_at: datetime
    worker: Step | None = None  # None until they sign, like the supervisor
    supervisor: Step | None = None

    @property
    def signers(self) -> list[str]:
        """The service numbers of those who have signed."""
        return [step.service_no for step in (self.worker, self.supervisor) if step]

    @property
    def is_signed(self) -> bool:
        """Whether both people have signed."""
        return self.worker is not None and self.supervisor is not None
