from collections.abc import Iterable

from google.cloud.firestore import AsyncClient, AsyncTransaction, FieldFilter

from database.documents import from_document, is_usable_id, to_document
from domain.user.entities import NewUser, User


class UserRepository:
    def __init__(self, client: AsyncClient, tx: AsyncTransaction):
        self._client = client
        self._tx = tx

    async def get(self, service_no: str) -> User | None:
        users = await self.list_by_service_no([service_no])
        return users[0] if users else None

    async def list_by_service_no(self, service_nos: Iterable[str]) -> list[User]:
        """The users that exist, in no particular order."""
        refs = [self._ref(service_no) for service_no in set(service_nos) if is_usable_id(service_no)]
        if not refs:
            return []
        # Not the transaction's own get_all, which fails in version 2.34.
        found = self._client.get_all(refs, transaction=self._tx)
        return [_user(snapshot) async for snapshot in found if snapshot.exists]

    async def list_by_auth_subject(self, subject: str) -> list[User]:
        """There should be one at most. Returns two if there are more, so the caller can tell."""
        found = self._client.collection("users").where(filter=FieldFilter("auth_subject", "==", subject)).limit(2)
        return [_user(snapshot) async for snapshot in found.stream(transaction=self._tx)]

    async def add(self, user: NewUser) -> User:
        self._tx.create(self._ref(user.service_no), to_document(user, "service_no"))
        return User(service_no=user.service_no, name=user.name, squadron_id=user.squadron_id)

    async def update_identity(self, service_no: str, *, name: str, squadron_id: str) -> None:
        self._tx.update(self._ref(service_no), {"name": name, "squadron_id": squadron_id})

    def _ref(self, service_no: str):
        return self._client.document("users", service_no)


def _user(snapshot) -> User:
    return from_document(User, snapshot.to_dict(), service_no=snapshot.id)
