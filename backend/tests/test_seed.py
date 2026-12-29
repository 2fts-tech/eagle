"""Loading a seed file. The start script does it every time, so it must never change what is there."""
import json
from pathlib import Path

import pytest

from conftest import count_launches
from seed import seed

DATA = {
    "squadrons": ["A VGS"],
    "winches": {
        "1": {"registration": "W1", "squadron_id": "A VGS", "counters": {"left": 2, "right": 1, "hours": 6.2}},
        "2": {"registration": "W2", "squadron_id": "A VGS"},
    },
    "users": {"OP-A": {"name": "Jane Smith", "squadron_id": "A VGS", "auth_subject": "user_1"}},
}


async def everything(db) -> dict[str, dict]:
    return {
        f"{name}/{record.id}": record.to_dict()
        for name in ("squadrons", "winches", "users")
        async for record in db.collection(name).stream()
    }


@pytest.mark.asyncio
async def test_it_adds_what_is_missing(db, runner):
    await db.document("squadrons/A VGS").set({})

    assert await seed(runner, DATA) == 3

    assert await everything(db) == {
        "squadrons/A VGS": {},
        "winches/1": DATA["winches"]["1"],
        "winches/2": {**DATA["winches"]["2"], "counters": {"left": None, "right": None, "hours": None}},
        "users/OP-A": DATA["users"]["OP-A"],
    }


@pytest.mark.asyncio
async def test_it_leaves_alone_what_is_there(db, runner):
    await seed(runner, DATA)
    await db.document("winches/1").update({"counters.left": 50, "registration": "RENAMED"})
    await db.document("winches/1/days/2026-06-06").set({"launches": {"a": {}}})
    await db.document("users/OP-A").update({"name": "Jane Jones"})
    before = await everything(db)

    assert await seed(runner, DATA) == 0

    assert await everything(db) == before
    assert await count_launches(db) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("wrong", [
    {"winches": {"one": DATA["winches"]["1"]}},
    {"winches": {"1": DATA["winches"]["1"], "2": {"registration": "W2", "squadron_id": "GHOST VGS"}}},
    {"winches": {"1": {"registration": "W1"}}},
    {"users": {"OP-A": {**DATA["users"]["OP-A"], "squadron_id": "GHOST VGS"}}},
], ids=["winch-id-not-a-number", "unknown-squadron", "winch-without-a-squadron", "user-in-an-unknown-squadron"])
async def test_a_file_with_a_mistake_saves_nothing(wrong, db, runner):
    with pytest.raises(ValueError):
        await seed(runner, {**DATA, **wrong})

    assert await everything(db) == {}


@pytest.mark.asyncio
async def test_a_squadron_saved_earlier_does_not_have_to_be_in_the_file(db, runner):
    await db.document("squadrons/A VGS").set({})

    assert await seed(runner, {"winches": DATA["winches"]}) == 2


@pytest.mark.asyncio
async def test_the_sample_data_can_be_loaded(db, runner):
    data = json.loads(Path(__file__).parents[1].joinpath("database/seed.json").read_text())

    await seed(runner, data)

    saved = await everything(db)
    assert saved["winches/1"]["counters"] == {"left": 2, "right": 1, "hours": 6.2}
    assert {saved[f"winches/{winch_id}"]["squadron_id"] for winch_id in (101, 102)} == {"testvgs"}
    trainees = {path for path, record in saved.items() if path.startswith("users/") and record["squadron_id"] == "testvgs"}
    assert len(trainees) >= 2, "people to add as a trainee on the test winches"
    assert "users/TEST001" not in trainees, "that is a real login on the test site, which adds itself"
