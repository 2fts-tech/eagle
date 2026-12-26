from typing import Literal
from pydantic import BaseModel
from core.schemas import ORMModel

class OperatorRead(ORMModel):
    service_no: str
    name: str
    squadron_id: str
    qualification_level: Literal["trainee", "operator", "instructor", "examiner"]


class Person(BaseModel):
    """Someone named in a winch's records. The name is the service number if they have left the squadron."""

    service_no: str
    name: str
