"""Turns records into dataclasses and back, and refuses any that do not fit."""
from dataclasses import asdict
from datetime import datetime
from functools import lru_cache
from typing import Any, TypeVar

from pydantic import TypeAdapter

Entity = TypeVar("Entity")

_adapter = lru_cache(TypeAdapter)  # slow to build


def from_document(entity: type[Entity], data: dict[str, Any], **ids: Any) -> Entity:
    """Build the dataclass from a record's fields and whatever its ID holds. Unknown fields are ignored."""
    return _adapter(entity).validate_python({**_plain(data), **ids})


def to_document(record: Any, *ids: str) -> dict[str, Any]:
    """The fields to save, without the ones held in the record's ID."""
    data = asdict(record)
    _adapter(type(record)).validate_python(data)
    return {name: value for name, value in data.items() if name not in ids}


def is_usable_id(value: str) -> bool:
    """Whether Firestore can look a record up by this ID. A slash would point at a different record."""
    return (
        0 < len(value.encode()) <= 1500
        and "/" not in value
        and value not in (".", "..")
        and not (value.startswith("__") and value.endswith("__"))
    )


def _plain(value: Any) -> Any:
    """Replace the library's own type of time with an ordinary one."""
    if isinstance(value, dict):
        return {key: _plain(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_plain(item) for item in value]
    if isinstance(value, datetime):
        return datetime.combine(value.date(), value.time(), value.tzinfo)
    return value
