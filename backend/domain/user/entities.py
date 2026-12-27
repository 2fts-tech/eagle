from dataclasses import dataclass


@dataclass(frozen=True)
class User:
    service_no: str
    name: str
    squadron_id: str


@dataclass(frozen=True)
class NewUser:
    service_no: str
    auth_subject: str
    name: str
    squadron_id: str
