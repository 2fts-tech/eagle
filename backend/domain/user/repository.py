from dataclasses import asdict

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from domain.user import model
from domain.user.entities import NewUser, User


class UserRepository:
    def __init__(self, session: AsyncSession):
        self._session = session

    async def get(self, service_no: str) -> User | None:
        row = await self._session.scalar(select(model.User).where(model.User.service_no == service_no))
        return row and row.to_entity(User)

    async def get_by_auth_subject(self, subject: str) -> User | None:
        row = await self._session.scalar(select(model.User).where(model.User.auth_subject == subject))
        return row and row.to_entity(User)

    async def list_for_squadron(self, squadron_id: str) -> list[User]:
        rows = await self._session.scalars(select(model.User).where(model.User.squadron_id == squadron_id))
        return [row.to_entity(User) for row in rows]

    async def add(self, user: NewUser) -> User:
        row = model.User(**asdict(user))
        self._session.add(row)
        await self._session.flush()
        return row.to_entity(User)

    async def update_identity(self, service_no: str, *, name: str, squadron_id: str) -> None:
        await self._session.execute(
            update(model.User)
            .where(model.User.service_no == service_no)
            .values(name=name, squadron_id=squadron_id)
        )
