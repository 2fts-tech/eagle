from dataclasses import dataclass


@dataclass(frozen=True)
class Counters:
    """The last launch number on each drum and the last hours reading. None if there has never been one."""

    left: int | None = None
    right: int | None = None
    hours: float | None = None


@dataclass(frozen=True)
class Winch:
    id: int
    registration: str
    squadron_id: str
    counters: Counters = Counters()
