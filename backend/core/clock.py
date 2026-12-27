from datetime import datetime, timezone


def utc_now() -> datetime:
    """The server decides what day it is, in UTC (A-002)."""
    return datetime.now(timezone.utc)
