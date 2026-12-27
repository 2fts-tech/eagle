"""How far a winch has got in its day. No database needed."""
from datetime import datetime

import pytest

from domain.day_log.entities import DayLog, DayProgress


def day_log(log_id: int, log_type: str, hour: int = 9, operator_sn: str = "OP-A") -> DayLog:
    return DayLog(id=log_id, squadron_id="A VGS", winch_id=1, type=log_type,
                  timestamp=datetime(2026, 6, 6, hour, 0, 0), operator_sn=operator_sn, trainee=None, hours=None)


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


@pytest.mark.parametrize(("logs", "stage"), [
    pytest.param([], "inspection", id="nothing-yet"),
    pytest.param([("cable_check", "OP-A"), ("sign_on", "OP-A")], "inspection", id="signed-on-without-an-inspection"),
    pytest.param([("di", "OP-A")], "sign_on", id="inspected-by-them-but-not-signed-on"),
    pytest.param([("di", "OP-B"), ("sign_on", "OP-A")], "launch", id="signed-on"),
    pytest.param([("di", "OP-A"), ("sign_on", "OP-A"), ("sign_on", "OP-B")], "sign_on", id="someone-else-took-over"),
    pytest.param([("di", "OP-A"), ("sign_on", "OP-A"), ("sign_on", "OP-B"), ("sign_on", "OP-A")], "launch",
                 id="took-the-winch-back"),
    pytest.param([("di", "OP-A"), ("sign_on", "OP-B"), ("finish_day", "OP-B")], "finished", id="finished-by-anyone"),
    pytest.param([("finish_day", "OP-A")], "finished", id="finished-without-an-inspection"),
])
def test_the_stage_depends_on_who_is_asking(logs, stage):
    progress = DayProgress(day_log(i, log_type, operator_sn=sn) for i, (log_type, sn) in enumerate(logs))

    assert progress.stage_for("OP-A") == stage
