from google.cloud.firestore import AsyncClient, AsyncTransaction

from database.documents import is_usable_id


class SquadronRepository:
    def __init__(self, client: AsyncClient, tx: AsyncTransaction):
        self._client = client
        self._tx = tx

    async def exists(self, squadron_id: str) -> bool:
        if not is_usable_id(squadron_id):
            return False
        return (await self._client.document("squadrons", squadron_id).get(transaction=self._tx)).exists

    async def add(self, squadron_id: str) -> None:
        self._tx.create(self._client.document("squadrons", squadron_id), {})
