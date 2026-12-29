import inspect
import os
from datetime import datetime
from unittest.mock import create_autospec

import httpx
import pytest
import pytest_asyncio
from google.cloud.firestore import AsyncClient

# Most tests empty the database, so they only ever run on the emulator, in a project of their own.
# test_clashes.py cleans up after itself, so it can also run on a real one:
# CLASH_TEST_PROJECT=<project ID> pytest tests/test_clashes.py
if os.environ.get("CLASH_TEST_PROJECT") == "eagle-1626d":
    pytest.exit("eagle-1626d is for production. Use the test project.", 2)
if not (os.environ.get("CLASH_TEST_PROJECT") or os.environ.get("FIRESTORE_EMULATOR_HOST")):
    pytest.exit("Set FIRESTORE_EMULATOR_HOST and start the emulator: docker compose up -d --wait firestore", 2)
os.environ["GOOGLE_CLOUD_PROJECT"] = os.environ.get("CLASH_TEST_PROJECT") or "demo-tests"
os.environ.setdefault("ENVIRONMENT", "test")

from auth import Principal, get_current_principal, get_refreshed_principal
from database.firestore import TransactionRunner
from dependencies import get_transaction_runner
from domain.repositories import Repos
from main import app

ON_A_REAL_DATABASE = bool(os.environ.get("CLASH_TEST_PROJECT"))
if ON_A_REAL_DATABASE:
    os.environ.pop("FIRESTORE_EMULATOR_HOST", None)  # after the imports, because .env may set it


def pytest_collection_modifyitems(items):
    if ON_A_REAL_DATABASE:
        items[:] = [item for item in items if item.path.name == "test_clashes.py"]


@pytest_asyncio.fixture
async def db() -> AsyncClient:
    """An empty Firestore database."""
    client = AsyncClient(project="demo-tests")
    async with httpx.AsyncClient() as http:
        response = await http.delete(
            f"http://{os.environ['FIRESTORE_EMULATOR_HOST']}/emulator/v1/projects/demo-tests/databases/(default)/documents"
        )
    response.raise_for_status()
    return client


@pytest.fixture
def runner() -> TransactionRunner[Repos]:
    """The app's runner. Each test has its own event loop, so it needs its own client too."""
    return TransactionRunner(Repos)


@pytest.fixture(autouse=True)
def override_dependency(runner):
    app.dependency_overrides[get_transaction_runner] = lambda: runner
    app.dependency_overrides[get_current_principal] = lambda: Principal(
        subject="test-subject",
        squadron_id="123 VGS",
        operator_sn="test-operator",
        bypass_authorization=True,
    )
    # /home signs in its own way, but as the same user.
    app.dependency_overrides[get_refreshed_principal] = lambda: app.dependency_overrides[get_current_principal]()
    yield
    app.dependency_overrides.clear()


# For API tests, which start from records saved like this


async def save_world(db: AsyncClient, winches: dict[int, str], users: dict[str, str]) -> None:
    """Save winches and users, each given with its squadron, and those squadrons."""
    for squadron_id in {*winches.values(), *users.values()}:
        await db.document("squadrons", squadron_id).set({})
    for winch_id, squadron_id in winches.items():
        await db.document("winches", str(winch_id)).set({"registration": f"W{winch_id}", "squadron_id": squadron_id})
    for service_no, squadron_id in users.items():
        await db.document("users", service_no).set({
            "auth_subject": f"user_{service_no}", "name": f"Operator {service_no}", "squadron_id": squadron_id,
        })


async def save_counters(db: AsyncClient, winch_id: int, **counters) -> None:
    await db.document("winches", str(winch_id)).update({"counters": counters})


async def save_in_day(
    db: AsyncClient, when: datetime, winch_id: int, squadron_id: str, *,
    launch: dict | None = None, brought_forward: dict | None = None, **steps: dict,
) -> None:
    """Add steps, a launch or the numbers brought forward to a winch's day. The day is created if needed.

    A step is inspection, sign_on, cable_check or finish_day, given as the fields that matter to the test.
    """
    ref = db.document("winches", str(winch_id), "days", when.date().isoformat())
    day = (await ref.get()).to_dict() or {
        "squadron_id": squadron_id, "brought_forward": {}, "sign_ons": [], "launches": {},
    }
    for name, values in steps.items():
        step = {"service_no": "OP-A", "timestamp": when, **values}
        if name == "sign_on":
            day["sign_ons"].append({"trainee": None, **step})
        elif name == "cable_check":
            day[name] = step
        else:
            day[name] = {"hours": 1.0, **step}
    if launch:
        launch = {"drum": "left", "launched_at": when, "operator_sn": "OP-A", **launch}
        day["launches"][launch.pop("id")] = launch
    if brought_forward:
        day["brought_forward"] = brought_forward
    await ref.set(day)


async def count_launches(db: AsyncClient) -> int:
    return sum([len(day.to_dict()["launches"]) async for day in db.collection_group("days").stream()])


async def count_steps(db: AsyncClient) -> int:
    """How many steps all days hold, counting each sign-on."""
    days = [day.to_dict() async for day in db.collection_group("days").stream()]
    once = ("inspection", "cable_check", "finish_day")
    return sum(len(day["sign_ons"]) + sum(name in day for name in once) for day in days)


async def count_remarks(db: AsyncClient) -> int:
    return len([remark async for remark in db.collection_group("remarks").stream()])


async def count_repairs(db: AsyncClient) -> int:
    return len([repair async for repair in db.collection_group("repairs").stream()])


# For service tests, which use no database


@pytest.fixture
def repos():
    """Repos of mocks that accept only the real methods and arguments, and find nothing by default."""
    repos = Repos(client=None, tx=None)
    for name, repository in vars(repos).items():
        mock = create_autospec(repository, instance=True)
        for method, _ in inspect.getmembers(type(repository), inspect.iscoroutinefunction):
            getattr(mock, method).return_value = [] if method.startswith("list_") else None
        setattr(repos, name, mock)
    return repos


class FakeTransactionRunner:
    """Runs functions against the mocks. Set times to 2 to act like a database that retries."""

    def __init__(self, repos):
        self.repos = repos
        self.times = 1
        self.used = set()

    async def run(self, fn):
        self.used.add("run")
        for _ in range(self.times):
            result = await fn(self.repos)
        return result

    async def read(self, fn):
        self.used.add("read")
        return await fn(self.repos)


@pytest.fixture
def tx(repos):
    return FakeTransactionRunner(repos)
