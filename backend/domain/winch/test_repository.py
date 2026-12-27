import pytest
from pydantic import ValidationError

from domain.winch.entities import Counters, Winch

W9 = {"registration": "AB 12 CD", "squadron_id": "123 VGS", "counters": {"left": 7, "right": None, "hours": 3}}


@pytest.mark.asyncio
async def test_get_returns_the_winch_or_nothing(db, runner):
    await db.document("winches/9").set(W9)
    await db.document("winches/10").set({"registration": "NEW", "squadron_id": "123 VGS"})

    assert await runner.read(lambda repos: repos.winches.get(9)) == Winch(
        id=9, registration="AB 12 CD", squadron_id="123 VGS", counters=Counters(left=7, right=None, hours=3.0),
    )
    assert (await runner.read(lambda repos: repos.winches.get(10))).counters == Counters()
    assert await runner.read(lambda repos: repos.winches.get(99)) is None


@pytest.mark.asyncio
async def test_a_winch_with_a_field_missing_is_an_error(db, runner):
    await db.document("winches/9").set({"registration": "AB 12 CD"})

    with pytest.raises(ValidationError):
        await runner.read(lambda repos: repos.winches.get(9))


@pytest.mark.asyncio
async def test_list_for_squadron_is_in_number_order_and_leaves_others_out(db, runner):
    for winch_id, squadron_id in ((10, "123 VGS"), (9, "123 VGS"), (11, "456 VGS")):
        await db.document(f"winches/{winch_id}").set({**W9, "squadron_id": squadron_id})

    winches = await runner.read(lambda repos: repos.winches.list_for_squadron("123 VGS"))

    assert [winch.id for winch in winches] == [9, 10]
    assert winches[0].counters.left == 7
    assert await runner.read(lambda repos: repos.winches.list_for_squadron("EMPTY VGS")) == []


@pytest.mark.asyncio
async def test_save_counters_changes_nothing_else(db, runner):
    await db.document("winches/9").set({**W9, "added_later": 1})

    await runner.run(lambda repos: repos.winches.save_counters(9, Counters(left=8, right=2, hours=4.5)))

    assert (await db.document("winches/9").get()).to_dict() == {
        **W9, "added_later": 1, "counters": {"left": 8, "right": 2, "hours": 4.5},
    }
