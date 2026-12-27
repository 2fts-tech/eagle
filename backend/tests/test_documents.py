"""A record that is not what the code expects is refused, both when it is read and when it is written."""
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Literal

import pytest
from google.api_core.datetime_helpers import DatetimeWithNanoseconds
from pydantic import ValidationError

from database.documents import from_document, is_usable_id, to_document

NINE = datetime(2026, 6, 6, 9, 0, 0, 123456, tzinfo=timezone.utc)


@dataclass(frozen=True)
class Step:
    drum: Literal["left", "right"]
    at: datetime
    hours: float | None


@dataclass(frozen=True)
class Record:
    id: int
    steps: list[Step]
    notes: dict[str, int] = field(default_factory=dict)


def document(**changes) -> dict:
    step = {"drum": "left", "at": DatetimeWithNanoseconds.from_rfc3339("2026-06-06T09:00:00.123456Z"), "hours": 3}
    return {"steps": [{**step, **changes}], "added_later": 1}


def test_a_document_becomes_its_dataclass_with_plain_utc_times():
    record = from_document(Record, document(), id=7)

    assert record == Record(id=7, steps=[Step(drum="left", at=NINE, hours=3.0)])
    assert type(record.steps[0].at) is datetime
    assert record.steps[0].at.utcoffset() == timedelta(0)


@pytest.mark.parametrize("data", [
    document(drum="middle"), document(at="soon"), document(at=None), document(hours="many"),
    {}, {"steps": [{"drum": "left", "hours": 3}]},
])
def test_a_document_that_is_wrong_or_incomplete_is_refused(data):
    with pytest.raises(ValidationError):
        from_document(Record, data, id=7)


def test_a_dataclass_becomes_a_document_without_its_id():
    record = Record(id=7, steps=[Step(drum="left", at=NINE, hours=None)])

    assert to_document(record, "id") == {"steps": [{"drum": "left", "at": NINE, "hours": None}], "notes": {}}


@pytest.mark.parametrize("step", [
    Step(drum="middle", at=NINE, hours=1), Step(drum="left", at=None, hours=1),
])
def test_a_dataclass_with_a_wrong_value_is_not_written(step):
    with pytest.raises(ValidationError):
        to_document(Record(id=7, steps=[step]), "id")


@pytest.mark.parametrize(("value", "usable"), [
    ("OP-A", True), ("é b", True), ("_a_", True), ("x" * 1500, True),
    ("", False), ("a/days/b", False), (".", False), ("..", False), ("__x__", False), ("x" * 1501, False),
])
def test_ids_firestore_cannot_use_are_spotted(value, usable):
    assert is_usable_id(value) is usable
