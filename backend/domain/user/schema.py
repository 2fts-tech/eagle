from pydantic import BaseModel

from core.schemas import ORMModel

class UserRead(ORMModel):
    service_no: str
    name: str
    squadron_id: str


class Person(ORMModel):
    """Someone named in a winch's records. The name is the service number if they have left the squadron."""

    service_no: str
    name: str


class Initials(BaseModel):
    """Enough to notice a service number that belongs to someone else, without giving their name."""

    initials: str
