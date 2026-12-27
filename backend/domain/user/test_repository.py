from dataclasses import replace

import pytest
from sqlalchemy import select

from domain.user import entities
from domain.user.model import User
from domain.user.repository import UserRepository

JANE = entities.User(service_no="OP-1", name="Jane Smith", squadron_id="A VGS")
NEW_JANE = entities.NewUser(
    service_no="OP-1", auth_subject="user_1", name="Jane Smith", squadron_id="A VGS",
)


async def saved_users(db_session) -> list[tuple]:
    """The rows in the database, not the objects this session already holds."""
    return [tuple(row) for row in await db_session.execute(
        select(User.service_no, User.auth_subject, User.name, User.squadron_id).order_by(User.service_no)
    )]


@pytest.mark.asyncio
async def test_add_saves_the_user_and_returns_it(db_session):
    assert await UserRepository(db_session).add(NEW_JANE) == JANE
    assert await saved_users(db_session) == [("OP-1", "user_1", "Jane Smith", "A VGS")]


@pytest.mark.asyncio
async def test_get_finds_a_user_by_service_number(db_session):
    users = UserRepository(db_session)
    await users.add(NEW_JANE)

    assert await users.get("OP-1") == JANE
    assert await users.get("user_1") is None


@pytest.mark.asyncio
async def test_get_by_auth_subject_finds_a_user_by_clerk_user(db_session):
    users = UserRepository(db_session)
    await users.add(NEW_JANE)

    assert await users.get_by_auth_subject("user_1") == JANE
    assert await users.get_by_auth_subject("OP-1") is None


@pytest.mark.asyncio
async def test_update_identity_changes_only_that_users_name_and_squadron(db_session):
    users = UserRepository(db_session)
    await users.add(NEW_JANE)
    await users.add(replace(NEW_JANE, service_no="OP-2", auth_subject="user_2"))

    await users.update_identity("OP-1", name="Jane Jones", squadron_id="B VGS")

    assert await saved_users(db_session) == [
        ("OP-1", "user_1", "Jane Jones", "B VGS"),
        ("OP-2", "user_2", "Jane Smith", "A VGS"),
    ]


@pytest.mark.asyncio
async def test_list_for_squadron_returns_only_that_squadrons_users(db_session):
    users = UserRepository(db_session)
    await users.add(NEW_JANE)
    await users.add(replace(NEW_JANE, service_no="OP-2", auth_subject="user_2"))
    await users.add(replace(NEW_JANE, service_no="OP-3", auth_subject="user_3", squadron_id="B VGS"))

    listed = await users.list_for_squadron("A VGS")

    assert sorted(listed, key=lambda user: user.service_no) == [JANE, replace(JANE, service_no="OP-2")]
    assert await users.list_for_squadron("EMPTY VGS") == []
