"""What the winch picker shows. No database needed."""
from datetime import date, datetime, timezone

import pytest

from core.principal import Principal
from domain.day_log.entities import DayLog
from domain.home.schema import Home, HomeWinch
from domain.home.service import HomeService
from domain.operator.entities import Operator
from domain.winch.entities import Winch

# Already the next day in the UK, but not in UTC.
NOW = datetime(2026, 6, 6, 23, 30, 0, tzinfo=timezone.utc)
CALLER = Principal(subject="user", squadron_id="A VGS", operator_sn="OP-A")
OP_A = Operator(service_no="OP-A", name="Jane Smith", squadron_id="A VGS", qualification_level="operator")


@pytest.fixture
def home(repos, tx):
    repos.operators.get.side_effect = {"OP-A": OP_A}.get
    return HomeService(tx, now=lambda: NOW)


@pytest.mark.asyncio
async def test_home_shows_the_operator_and_each_winchs_own_status(repos, home):
    repos.winches.list_for_squadron.return_value = [
        Winch(id=1, registration="W1", squadron_id="A VGS"), Winch(id=2, registration="W2", squadron_id="A VGS"),
    ]
    repos.day_logs.list_for_squadron_day.return_value = [
        DayLog(id=1, squadron_id="A VGS", winch_id=2, type="di", timestamp=datetime(2026, 6, 6, 9, 0, 0),
               operator_sn="OP-A", trainee=None, hours=None),
    ]

    assert await home.get(CALLER) == Home(operator=OP_A, winches=[
        HomeWinch(id=1, registration="W1", status="default"),
        HomeWinch(id=2, registration="W2", status="di_complete"),
    ])
    repos.winches.list_for_squadron.assert_awaited_once_with("A VGS")
    repos.day_logs.list_for_squadron_day.assert_awaited_once_with("A VGS", date(2026, 6, 6))


@pytest.mark.asyncio
async def test_a_squadron_with_no_winches_gets_an_empty_list(home):
    assert await home.get(CALLER) == Home(operator=OP_A, winches=[])
