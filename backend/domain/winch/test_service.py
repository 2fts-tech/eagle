"""What each winch endpoint returns and refuses. No database needed."""
from dataclasses import replace
from datetime import date, datetime

import pytest

from core.errors import Forbidden, NotFound
from core.principal import Principal
from domain.day_log.entities import DayLog
from domain.operator.entities import Operator
from domain.winch.entities import Winch
from domain.winch.schema import BroughtForwardInfoResponse, WinchStatusRead
from domain.winch.service import WinchService

SQN_A, SQN_B = "A VGS", "B VGS"
DAY = date(2026, 6, 6)
CALLER = Principal(subject="user", squadron_id=SQN_A, operator_sn="OP-A")
BYPASS = replace(CALLER, bypass_authorization=True)

WINCH_1 = Winch(id=1, registration="W1", squadron_id=SQN_A)
WINCH_2 = Winch(id=2, registration="W2", squadron_id=SQN_A)
WINCH_B = Winch(id=3, registration="W3", squadron_id=SQN_B)
OP_A = Operator(service_no="OP-A", name="Jane Smith", squadron_id=SQN_A, qualification_level="operator")


def day_log(log_type: str = "sign_on", winch_id: int = 1) -> DayLog:
    return DayLog(id=1, squadron_id=SQN_A, winch_id=winch_id, type=log_type,
                  timestamp=datetime(2026, 6, 6, 9, 0, 0), operator_sn="OP-A", trainee=None, hours=None)


@pytest.fixture
def winches(repos, tx):
    repos.winches.get.side_effect = {winch.id: winch for winch in (WINCH_1, WINCH_2, WINCH_B)}.get
    repos.operators.get.side_effect = {"OP-A": OP_A}.get
    repos.squadrons.exists.side_effect = lambda squadron_id: squadron_id != "GHOST VGS"
    return WinchService(tx)


async def assert_refused(call, error: type[Exception], message: str) -> None:
    with pytest.raises(error) as refused:
        await call
    assert str(refused.value) == message


# --- One winch ---


@pytest.mark.asyncio
@pytest.mark.parametrize("read", [
    lambda winches, winch_id: winches.get(CALLER, winch_id),
    lambda winches, winch_id: winches.brought_forward(CALLER, winch_id, DAY),
], ids=["get", "brought_forward"])
async def test_a_winch_the_caller_may_not_use_is_refused(read, winches):
    await assert_refused(read(winches, 99), NotFound, "Winch not found")
    await assert_refused(read(winches, WINCH_B.id), Forbidden, "Operator is not authorized for this winch")


@pytest.mark.asyncio
async def test_get_returns_the_winch(winches):
    assert await winches.get(CALLER, 1) == WINCH_1


@pytest.mark.asyncio
async def test_brought_forward_reads_each_drum_and_the_latest_hours(repos, winches):
    repos.launches.last_number_before.side_effect = lambda winch_id, drum, day: {
        (1, "left", DAY): 7, (1, "right", DAY): None,
    }[winch_id, drum, day]
    repos.day_logs.latest_hours.side_effect = {1: 100.5}.get

    assert await winches.brought_forward(CALLER, 1, DAY) == BroughtForwardInfoResponse(left=7, right=None, hours=100.5)


# --- A squadron's winches ---


@pytest.mark.asyncio
@pytest.mark.parametrize("read", [
    lambda winches, principal, squadron_id: winches.list_for_squadron(principal, squadron_id),
    lambda winches, principal, squadron_id: winches.statuses_for_squadron(principal, squadron_id, DAY),
], ids=["list", "statuses"])
async def test_a_squadrons_winches_are_refused_or_missing(read, winches):
    await assert_refused(read(winches, CALLER, "GHOST VGS"), Forbidden, "Squadron is not authorized")
    await assert_refused(read(winches, BYPASS, "GHOST VGS"), NotFound, "Squadron not found")
    await assert_refused(read(winches, CALLER, SQN_A), NotFound, "Winches not found")


@pytest.mark.asyncio
async def test_list_returns_the_squadrons_winches(repos, winches):
    repos.winches.list_for_squadron.return_value = [WINCH_1, WINCH_2]

    assert await winches.list_for_squadron(CALLER, SQN_A) == [WINCH_1, WINCH_2]
    repos.winches.list_for_squadron.assert_awaited_once_with(SQN_A)


@pytest.mark.asyncio
@pytest.mark.parametrize(("log_types", "status"), [
    ([], "default"),
    (["cable_check"], "default"),
    (["di"], "di_complete"),
    (["di", "cable_check", "sign_on"], "in_use"),
    (["finish_day", "sign_on", "di"], "day_finished"),
])
async def test_status_is_the_furthest_step_reached_that_day(log_types, status, repos, winches):
    repos.winches.list_for_squadron.return_value = [WINCH_1, WINCH_2]
    repos.day_logs.list_for_squadron_day.return_value = [day_log(log_type) for log_type in log_types]

    assert await winches.statuses_for_squadron(CALLER, SQN_A, DAY) == [
        WinchStatusRead(id=1, registration="W1", squadron_id=SQN_A, status=status),
        # Winch 1's logs say nothing about winch 2.
        WinchStatusRead(id=2, registration="W2", squadron_id=SQN_A, status="default"),
    ]
    repos.day_logs.list_for_squadron_day.assert_awaited_once_with(SQN_A, DAY)
