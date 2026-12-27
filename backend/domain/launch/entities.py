from dataclasses import dataclass
from datetime import datetime
from typing import Literal

Drum = Literal["left", "right"]


@dataclass(frozen=True, kw_only=True)
class Launch:
    id: str
    number: int | None  # None for a burn
    drum: Drum
    launched_at: datetime  # always later than the launch saved before it, so it gives their order
    operator_sn: str

    @property
    def is_burn(self) -> bool:
        return self.number is None
