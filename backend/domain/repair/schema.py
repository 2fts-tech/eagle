from collections.abc import Callable
from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel

from domain.launch.entities import Drum
from domain.remark.schema import Text
from domain.repair.entities import Repair, Role
from domain.user.schema import Person


class RepairCreate(BaseModel):
    id: UUID  # made by the app, so that sending a repair again after a lost reply does not save it twice
    text: Text
    launch_id: str | None
    signing_as: Role | None  # what the person adding it did, if anything. It counts as their signature


class SignatureCreate(BaseModel):
    role: Role


class RepairView(BaseModel):
    """A repair as the winch screen lists it. A role is null until it is signed."""

    id: str
    text: str
    launch_id: str | None
    added_at: datetime
    worker: Person | None
    supervisor: Person | None
    can_delete: bool  # by the caller

    @classmethod
    def of(
        cls, repair: Repair, person: Callable[[str | None], Person | None], caller_sn: str, **more
    ) -> "RepairView":
        return cls(
            id=repair.id,
            text=repair.text,
            launch_id=repair.launch_id,
            added_at=repair.added_at,
            worker=repair.worker and person(repair.worker.service_no),
            supervisor=repair.supervisor and person(repair.supervisor.service_no),
            can_delete=repair.can_be_deleted_by(caller_sn),
            **more,
        )


class RepairLaunch(BaseModel):
    drum: Drum
    number: int | None  # None for a burn


class RepairDetail(RepairView):
    """Everything a signer needs to see before approving a repair."""

    registration: str
    day: date
    added_by: Person
    launch: RepairLaunch | None
