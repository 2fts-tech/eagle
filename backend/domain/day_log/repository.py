from collections.abc import Iterable
from dataclasses import replace
from datetime import date

from google.cloud.firestore import DELETE_FIELD, ArrayUnion, AsyncClient, AsyncTransaction
from google.cloud.firestore_v1.field_path import FieldPath

from database.documents import from_document, to_document
from domain.day_log.entities import Day, Finish, SignOn, Step
from domain.launch.entities import Launch


class DayRepository:
    """Each winch's days. One record holds a whole day, and a save touches only the part that changed."""

    def __init__(self, client: AsyncClient, tx: AsyncTransaction):
        self._client = client
        self._tx = tx

    async def get(self, winch_id: int, day: date) -> Day | None:
        days = await self.list_for_winches([winch_id], day)
        return days[0] if days else None

    async def list_for_winches(self, winch_ids: Iterable[int], day: date) -> list[Day]:
        """The days that exist, in no particular order."""
        refs = [self._ref(winch_id, day) for winch_id in winch_ids]
        if not refs:
            return []
        # Not the transaction's own get_all, which fails in version 2.34.
        found = self._client.get_all(refs, transaction=self._tx)
        return [_day(snapshot) async for snapshot in found if snapshot.exists]

    async def list_dates(self, winch_id: int) -> list[date]:
        found = self._days(winch_id).select([]).stream(transaction=self._tx)
        return sorted([date.fromisoformat(snapshot.id) async for snapshot in found])

    async def create(self, day: Day) -> None:
        """Fails if the day already exists."""
        data = {name: value for name, value in to_document(day, "winch_id", "date").items() if value is not None}
        if day.inspection and not day.inspection.corrected:
            del data["inspection"]["corrected"]
        data["launches"] = {launch.pop("id"): launch for launch in data["launches"]}
        self._tx.create(self._ref(day.winch_id, day.date), data)

    async def add_sign_on(self, winch_id: int, day: date, sign_on: SignOn) -> None:
        self._tx.update(self._ref(winch_id, day), {"sign_ons": ArrayUnion([to_document(sign_on)])})

    async def save_cable_check(self, winch_id: int, day: date, cable_check: Step) -> None:
        self._tx.update(self._ref(winch_id, day), {"cable_check": to_document(cable_check)})

    async def save_finish(self, winch_id: int, day: date, finish: Finish) -> None:
        self._tx.update(self._ref(winch_id, day), {"finish_day": to_document(finish)})

    async def add_launch(self, winch_id: int, day: date, launch: Launch) -> None:
        self._tx.update(self._ref(winch_id, day), {_launch_path(launch.id): to_document(launch, "id")})

    async def delete_launch(self, winch_id: int, day: date, launch_id: str) -> None:
        self._tx.update(self._ref(winch_id, day), {_launch_path(launch_id): DELETE_FIELD})

    async def delete(self, winch_id: int, day: date) -> None:
        self._tx.delete(self._ref(winch_id, day))

    def _days(self, winch_id: int):
        return self._client.collection("winches", str(winch_id), "days")

    def _ref(self, winch_id: int, day: date):
        return self._days(winch_id).document(day.isoformat())


def _launch_path(launch_id: str) -> str:
    """Quotes the ID, or a dot in it would point at something else."""
    return FieldPath("launches", launch_id).to_api_repr()


def _day(snapshot) -> Day:
    data = snapshot.to_dict()
    launches = [{**launch, "id": launch_id} for launch_id, launch in data["launches"].items()]
    day = from_document(
        Day, {**data, "launches": launches}, winch_id=snapshot.reference.parent.parent.id, date=snapshot.id
    )
    return replace(day, launches=sorted(day.launches, key=lambda launch: launch.launched_at))
