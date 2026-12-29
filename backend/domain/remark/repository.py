from datetime import date

from google.cloud.firestore import AsyncClient, AsyncTransaction, FieldFilter

from database.documents import from_document, to_document
from domain.remark.entities import Remark


class RemarkRepository:
    """Each winch's remarks. They are beside its days, not in them, so all of them can be listed on their own."""

    def __init__(self, client: AsyncClient, tx: AsyncTransaction):
        self._client = client
        self._tx = tx

    async def get(self, winch_id: int, remark_id: str) -> Remark | None:
        snapshot = await self._remarks(winch_id).document(remark_id).get(transaction=self._tx)
        return from_document(Remark, snapshot.to_dict(), id=snapshot.id) if snapshot.exists else None

    async def list_for_day(self, winch_id: int, day: date) -> list[Remark]:
        """In the order they were added."""
        found = self._remarks(winch_id).where(filter=FieldFilter("day", "==", day.isoformat()))
        remarks = [
            from_document(Remark, snapshot.to_dict(), id=snapshot.id)
            async for snapshot in found.stream(transaction=self._tx)
        ]
        return sorted(remarks, key=lambda remark: remark.added_at)

    async def save(self, winch_id: int, remark: Remark) -> None:
        """Saving the same one again changes nothing."""
        data = {**to_document(remark, "id"), "day": remark.day.isoformat()}  # Firestore has no type for a day
        self._tx.set(self._remarks(winch_id).document(remark.id), data)

    async def delete(self, winch_id: int, remark_id: str) -> None:
        self._tx.delete(self._remarks(winch_id).document(remark_id))

    def _remarks(self, winch_id: int):
        return self._client.collection("winches", str(winch_id), "remarks")
