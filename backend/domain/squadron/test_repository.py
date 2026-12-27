import pytest


@pytest.mark.asyncio
async def test_a_squadron_exists_only_under_its_exact_id(db, runner):
    await db.document("squadrons/123vgs").set({})

    async def found(repos):
        return [await repos.squadrons.exists(squadron_id) for squadron_id in ("123vgs", "123VGS", "", "123vgs/days/x")]

    assert await runner.read(found) == [True, False, False, False]
