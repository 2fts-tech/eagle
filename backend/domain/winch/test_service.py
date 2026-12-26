"""What each winch endpoint returns and refuses. No database needed."""
from datetime import date

import pytest

from core.errors import Forbidden, NotFound
from core.principal import Principal
from domain.operator.entities import Operator
from domain.winch.entities import Winch
from domain.winch.schema import BroughtForwardInfoResponse
from domain.winch.service import WinchService

SQN_A, SQN_B = "A VGS", "B VGS"
DAY = date(2026, 6, 6)
CALLER = Principal(subject="user", squadron_id=SQN_A, operator_sn="OP-A")

WINCH_1 = Winch(id=1, registration="W1", squadron_id=SQN_A)
WINCH_B = Winch(id=3, registration="W3", squadron_id=SQN_B)
OP_A = Operator(service_no="OP-A", name="Jane Smith", squadron_id=SQN_A, qualification_level="operator")


@pytest.fixture
def winches(repos, tx):
    repos.winches.get.side_effect = {winch.id: winch for winch in (WINCH_1, WINCH_B)}.get
    repos.operators.get.side_effect = {"OP-A": OP_A}.get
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
