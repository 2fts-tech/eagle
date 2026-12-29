from datetime import date

from google.cloud.firestore import AsyncClient, AsyncTransaction, FieldFilter

from database.documents import from_document, to_document
from domain.repair.entities import Repair


class RepairRepository:
    """Each winch's repairs, kept beside its days like the remarks."""

    def __init__(self, client: AsyncClient, tx: AsyncTransaction):
        self._client = client
        self._tx = tx

    async def get(self, winch_id: int, repair_id: str) -> Repair | None:
        snapshot = await self._repairs(winch_id).document(repair_id).get(transaction=self._tx)
        return from_document(Repair, snapshot.to_dict(), id=snapshot.id) if snapshot.exists else None

    async def list_for_day(self, winch_id: int, day: date) -> list[Repair]:
        """In the order they were added."""
        found = self._repairs(winch_id).where(filter=FieldFilter("day", "==", day.isoformat()))
        repairs = [
            from_document(Repair, snapshot.to_dict(), id=snapshot.id)
            async for snapshot in found.stream(transaction=self._tx)
        ]
        return sorted(repairs, key=lambda repair: repair.added_at)

    async def save(self, winch_id: int, repair: Repair) -> None:
        """Replaces the saved one, if there is one. A role is left out until it is signed."""
        data = {**to_document(repair, "id"), "day": repair.day.isoformat()}  # Firestore has no type for a day
        for role in ("worker", "supervisor"):
            if data[role] is None:
                del data[role]
        self._tx.set(self._repairs(winch_id).document(repair.id), data)

    async def delete(self, winch_id: int, repair_id: str) -> None:
        self._tx.delete(self._repairs(winch_id).document(repair_id))

    def _repairs(self, winch_id: int):
        return self._client.collection("winches", str(winch_id), "repairs")
