import pytest
from sqlalchemy.exc import IntegrityError

from domain.squadron.model import Squadron
from domain.user.model import User


@pytest.mark.asyncio
async def test_auth_subject_is_unique(db_session):
    db_session.add(Squadron(id="123 VGS"))
    db_session.add_all([
        User(service_no="SGT-2005", auth_subject="user_dup", name="A", squadron_id="123 VGS"),
        User(service_no="OFF-1001", auth_subject="user_dup", name="B", squadron_id="123 VGS"),
    ])

    with pytest.raises(IntegrityError):
        await db_session.commit()
