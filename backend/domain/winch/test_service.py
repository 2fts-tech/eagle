"""What each winch endpoint returns and refuses. No database needed."""
from datetime import date, datetime
from unittest.mock import call

import pytest

from core.errors import Forbidden, NotFound
from core.principal import Principal
from domain.launch.entities import Launch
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
    lambda winches, winch_id: winches.export(CALLER, winch_id, DAY),
    lambda winches, winch_id: winches.brought_forward(CALLER, winch_id, DAY),
], ids=["export", "brought_forward"])
async def test_a_winch_the_caller_may_not_use_is_refused(read, winches):
    await assert_refused(read(winches, 99), NotFound, "Winch not found")
    await assert_refused(read(winches, WINCH_B.id), Forbidden, "Operator is not authorized for this winch")


@pytest.mark.asyncio
async def test_export_names_people_from_the_winchs_squadron_on_the_day_asked_for(repos, winches):
    repos.operators.list_for_squadron.side_effect = {SQN_A: [OP_A]}.get
    repos.launches.list_for_day.side_effect = lambda winch_id, day: {(1, DAY): [
        Launch(launch_id=launch_id, launch_number=launch_id, squadron_id=SQN_A, winch_id=1, drum="right",
               timestamp=datetime(2026, 6, 6, 9, 0, 0), operator_sn=driver)
        for launch_id, driver in ((1, "OP-A"), (2, "GONE"))
    ]}[winch_id, day]

    export = await winches.export(CALLER, 1, DAY)

    assert [launch.driver.name for launch in export.launches.right] == ["Jane Smith", "GONE"]
    repos.day_logs.list_for_day.assert_awaited_once_with(1, DAY)
    assert repos.launches.last_number_before.await_args_list == [call(1, "left", DAY), call(1, "right", DAY)]


@pytest.mark.asyncio
async def test_brought_forward_reads_each_drum_and_the_latest_hours(repos, winches):
    repos.launches.last_number_before.side_effect = lambda winch_id, drum, day: {
        (1, "left", DAY): 7, (1, "right", DAY): None,
    }[winch_id, drum, day]
    repos.day_logs.latest_hours.side_effect = {1: 100.5}.get

    assert await winches.brought_forward(CALLER, 1, DAY) == BroughtForwardInfoResponse(left=7, right=None, hours=100.5)
