"""How far a winch has got in its day. No database needed."""
from datetime import datetime

import pytest

from domain.day_log.entities import DayLog, DayProgress


def day_log(log_id: int, log_type: str, hour: int = 9) -> DayLog:
    return DayLog(id=log_id, squadron_id="A VGS", winch_id=1, type=log_type,
                  timestamp=datetime(2026, 6, 6, hour, 0, 0), operator_sn="OP-A", trainee=None, hours=None)


@pytest.mark.parametrize(("log_types", "status"), [
    ([], "default"),
    (["cable_check"], "default"),
    (["di"], "di_complete"),
    (["di", "cable_check", "sign_on"], "in_use"),
    (["finish_day", "sign_on", "di"], "day_finished"),
])
def test_status_is_the_furthest_step_reached(log_types, status):
    assert DayProgress([day_log(i, log_type) for i, log_type in enumerate(log_types)]).status == status


def test_each_step_is_found_or_missing():
    inspection, finish = day_log(1, "di"), day_log(2, "finish_day")

    progress = DayProgress([finish, inspection])

    assert (progress.inspection, progress.finish) == (inspection, finish)
    assert (progress.sign_on, progress.cable_check) == (None, None)


def test_the_latest_sign_on_counts_by_time_then_by_id():
    early, late, same_time = day_log(9, "sign_on", hour=8), day_log(1, "sign_on"), day_log(2, "sign_on")

    assert DayProgress([late, early]).sign_on == late
    assert DayProgress([same_time, late, early]).sign_on == same_time
