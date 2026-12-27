"""How far a winch has got in its day. No database needed."""
from datetime import date, datetime, timezone

import pytest

from domain.day_log.entities import Day, DayProgress, Finish, Inspection, SignOn, Step
from domain.winch.entities import Counters

NINE = datetime(2026, 6, 6, 9, tzinfo=timezone.utc)
INSPECTION = Inspection(service_no="OP-A", timestamp=NINE, hours=1)
CABLE_CHECK = Step(service_no="OP-A", timestamp=NINE)
FINISH = Finish(service_no="OP-B", timestamp=NINE, hours=2)


def progress(*signed_on: str, **steps: Step) -> DayProgress:
    """A day on which these operators signed on, in this order, and these other steps were taken."""
    return DayProgress(Day(
        winch_id=1, date=date(2026, 6, 6), squadron_id="A VGS", brought_forward=Counters(), launches=[],
        sign_ons=[SignOn(service_no=service_no, timestamp=NINE) for service_no in signed_on], **steps,
    ))


@pytest.mark.parametrize(("day", "status"), [
    (progress(), "default"),
    (progress(cable_check=CABLE_CHECK), "default"),
    (progress(inspection=INSPECTION), "di_complete"),
    (progress("OP-A", inspection=INSPECTION, cable_check=CABLE_CHECK), "in_use"),
    (progress("OP-A", inspection=INSPECTION, finish_day=FINISH), "day_finished"),
])
def test_status_is_the_furthest_step_reached(day, status):
    assert day.status == status


def test_a_day_that_does_not_exist_has_not_started():
    assert (DayProgress(None).status, DayProgress(None).stage_for("OP-A")) == ("default", "inspection")


def test_each_step_is_found_or_missing():
    day = progress(inspection=INSPECTION, finish_day=FINISH)

    assert (day.inspection, day.finish) == (INSPECTION, FINISH)
    assert (day.sign_on, day.cable_check) == (None, None)


def test_the_sign_on_saved_last_counts():
    assert progress("OP-A", "OP-B").sign_on.service_no == "OP-B"


@pytest.mark.parametrize(("day", "stage"), [
    pytest.param(progress(), "inspection", id="nothing-yet"),
    pytest.param(progress("OP-A", cable_check=CABLE_CHECK), "inspection", id="signed-on-without-an-inspection"),
    pytest.param(progress(inspection=INSPECTION), "sign_on", id="inspected-by-them-but-not-signed-on"),
    pytest.param(progress("OP-A", inspection=INSPECTION), "launch", id="signed-on"),
    pytest.param(progress("OP-A", "OP-B", inspection=INSPECTION), "sign_on", id="someone-else-took-over"),
    pytest.param(progress("OP-A", "OP-B", "OP-A", inspection=INSPECTION), "launch", id="took-the-winch-back"),
    pytest.param(progress("OP-B", inspection=INSPECTION, finish_day=FINISH), "finished", id="finished-by-anyone"),
    pytest.param(progress(finish_day=FINISH), "finished", id="finished-without-an-inspection"),
])
def test_the_stage_depends_on_who_is_asking(day, stage):
    assert day.stage_for("OP-A") == stage
