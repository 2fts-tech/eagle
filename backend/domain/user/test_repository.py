from dataclasses import replace

import pytest
from google.api_core.exceptions import AlreadyExists

from domain.user.entities import NewUser, User

JANE = User(service_no="OP-1", name="Jane Smith", squadron_id="A VGS")
NEW_JANE = NewUser(service_no="OP-1", auth_subject="user_1", name="Jane Smith", squadron_id="A VGS")
SAVED_JANE = {"auth_subject": "user_1", "name": "Jane Smith", "squadron_id": "A VGS"}


async def saved(db) -> dict[str, dict]:
    return {snapshot.id: snapshot.to_dict() async for snapshot in db.collection("users").stream()}


@pytest.mark.asyncio
async def test_add_saves_the_user_and_returns_it(db, runner):
    assert await runner.run(lambda repos: repos.users.add(NEW_JANE)) == JANE
    assert await saved(db) == {"OP-1": SAVED_JANE}


@pytest.mark.asyncio
async def test_add_never_replaces_a_user(db, runner):
    await db.document("users/OP-1").set(SAVED_JANE)

    with pytest.raises(AlreadyExists):
        await runner.run(lambda repos: repos.users.add(replace(NEW_JANE, auth_subject="user_2")))
    assert await saved(db) == {"OP-1": SAVED_JANE}


@pytest.mark.asyncio
async def test_get_finds_a_user_by_service_number(db, runner):
    await db.document("users/OP-1").set(SAVED_JANE)
    # Firestore would read this record if asked for the user "OP-1/days/x".
    await db.document("users/OP-1/days/x").set(SAVED_JANE)

    assert await runner.read(lambda repos: repos.users.get("OP-1")) == JANE
    for unknown in ("user_1", "op-1", "", "OP-1/days/x", "..", "__x__"):
        assert await runner.read(lambda repos: repos.users.get(unknown)) is None


@pytest.mark.asyncio
async def test_list_by_service_no_returns_whoever_exists_once(db, runner):
    await db.document("users/OP-1").set(SAVED_JANE)
    await db.document("users/OP-2").set({**SAVED_JANE, "auth_subject": "user_2"})
    await db.document("users/OP-3").set({**SAVED_JANE, "auth_subject": "user_3"})

    users = await runner.read(lambda repos: repos.users.list_by_service_no(["OP-2", "OP-1", "OP-1", "GONE", "a/b"]))

    assert sorted(users, key=lambda user: user.service_no) == [JANE, replace(JANE, service_no="OP-2")]
    assert await runner.read(lambda repos: repos.users.list_by_service_no([])) == []


@pytest.mark.asyncio
async def test_list_by_auth_subject_shows_when_a_login_has_more_than_one_user(db, runner):
    for service_no, subject in (("OP-1", "user_1"), ("OP-2", "user_2"), ("OP-3", "user_2"), ("OP-4", "user_2")):
        await db.document(f"users/{service_no}").set({**SAVED_JANE, "auth_subject": subject})

    async def find(repos):
        return [await repos.users.list_by_auth_subject(subject) for subject in ("user_1", "user_2", "OP-1")]

    one, several, nobody = await runner.read(find)
    assert (one, len(several), nobody) == ([JANE], 2, [])


@pytest.mark.asyncio
async def test_update_identity_changes_only_that_users_name_and_squadron(db, runner):
    await db.document("users/OP-1").set({**SAVED_JANE, "added_later": 1})
    await db.document("users/OP-2").set(SAVED_JANE)

    await runner.run(lambda repos: repos.users.update_identity("OP-1", name="Jane Jones", squadron_id="B VGS"))

    assert await saved(db) == {
        "OP-1": {"auth_subject": "user_1", "name": "Jane Jones", "squadron_id": "B VGS", "added_later": 1},
        "OP-2": SAVED_JANE,
    }
