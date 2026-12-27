from google.cloud.firestore import AsyncClient, AsyncTransaction, FieldFilter

from database.documents import from_document, to_document
from domain.winch.entities import Counters, Winch


class WinchRepository:
    def __init__(self, client: AsyncClient, tx: AsyncTransaction):
        self._client = client
        self._tx = tx

    async def get(self, winch_id: int) -> Winch | None:
        snapshot = await self._client.document("winches", str(winch_id)).get(transaction=self._tx)
        return from_document(Winch, snapshot.to_dict(), id=winch_id) if snapshot.exists else None

    async def list_for_squadron(self, squadron_id: str) -> list[Winch]:
        found = self._client.collection("winches").where(filter=FieldFilter("squadron_id", "==", squadron_id))
        winches = [
            from_document(Winch, snapshot.to_dict(), id=snapshot.id)
            async for snapshot in found.stream(transaction=self._tx)
        ]
        # Firestore sorts IDs as text, which puts 10 before 9.
        return sorted(winches, key=lambda winch: winch.id)

    async def add(self, winch: Winch) -> None:
        self._tx.create(self._client.document("winches", str(winch.id)), to_document(winch, "id"))

    async def save_counters(self, winch_id: int, counters: Counters) -> None:
        self._tx.update(self._client.document("winches", str(winch_id)), {"counters": to_document(counters)})
