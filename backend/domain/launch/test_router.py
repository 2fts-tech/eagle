import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy import text
from unittest.mock import patch
from datetime import datetime, timedelta, timezone
from main import app

@pytest.mark.asyncio
async def test_create_launch_rollback(db_session):
    await db_session.execute(text("INSERT INTO squadrons (id) VALUES ('sqn3')"))
    await db_session.execute(text("INSERT INTO winches (id, registration, squadron_id) VALUES (888, 'Winch 888', 'sqn3')"))
    await db_session.execute(text("INSERT INTO operators (service_no, auth_subject, name, squadron_id, qualification_level) VALUES ('12345', 'oid', 'Op', 'sqn3', 'operator')"))
    await db_session.execute(text("INSERT INTO day_log (id, squadron_id, winch_id, type, timestamp, operator_sn) VALUES (600, 'sqn3', 888, 'cable_check', CURRENT_TIMESTAMP, '12345')"))
    await db_session.commit()

    payload = {
        "squadron_id": "sqn3",
        "winch_id": 888,
        "operator_sn": "12345",
        "drum": "left",
        "is_burn": False
    }

    with patch('domain.launch.repository.LaunchRepository.add', autospec=True, side_effect=Exception("Simulated DB Error")):
        async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
            response = await ac.post("/launches", json=payload)
            assert response.status_code == 500
    
    result = await db_session.execute(text("SELECT COUNT(*) FROM launches WHERE winch_id = 888"))
    assert result.scalar() == 0


@pytest.mark.asyncio
async def test_create_launch_success(db_session):
    await db_session.execute(text("INSERT INTO squadrons (id) VALUES ('sqn4')"))
    await db_session.execute(text("INSERT INTO winches (id, registration, squadron_id) VALUES (889, 'Winch 889', 'sqn4')"))
    await db_session.execute(text("INSERT INTO operators (service_no, auth_subject, name, squadron_id, qualification_level) VALUES ('123456', 'oid2', 'Op2', 'sqn4', 'operator')"))
    await db_session.execute(text("INSERT INTO day_log (id, squadron_id, winch_id, type, timestamp, operator_sn) VALUES (601, 'sqn4', 889, 'cable_check', CURRENT_TIMESTAMP, '123456')"))
    await db_session.commit()

    payload = {
        "squadron_id": "sqn4",
        "winch_id": 889,
        "operator_sn": "123456",
        "drum": "left",
        "is_burn": False
    }

    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
        response = await ac.post("/launches", json=payload)
        assert response.status_code == 201
    
    result = await db_session.execute(text("SELECT COUNT(*) FROM launches WHERE winch_id = 889"))
    assert result.scalar() == 1


@pytest.mark.asyncio
async def test_create_launch_requires_cable_check(db_session):
    await db_session.execute(text("INSERT INTO squadrons (id) VALUES ('sqn4_no_check')"))
    await db_session.execute(text("INSERT INTO winches (id, registration, squadron_id) VALUES (893, 'Winch 893', 'sqn4_no_check')"))
    await db_session.execute(text("INSERT INTO operators (service_no, auth_subject, name, squadron_id, qualification_level) VALUES ('123457', 'oid_no_check', 'Op No Check', 'sqn4_no_check', 'operator')"))
    await db_session.commit()

    payload = {
        "squadron_id": "sqn4_no_check",
        "winch_id": 893,
        "operator_sn": "123457",
        "drum": "left",
        "is_burn": False
    }

    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
        response = await ac.post("/launches", json=payload)

    assert response.status_code == 400
    assert response.json()["detail"] == "A cable check must be signed before launches can be recorded."

    result = await db_session.execute(text("SELECT COUNT(*) FROM launches WHERE winch_id = 893"))
    assert result.scalar() == 0


@pytest.mark.asyncio
async def test_create_launch_rejected_after_finish_day(db_session):
    now = datetime.now(timezone.utc).isoformat()
    await db_session.execute(text("INSERT INTO squadrons (id) VALUES ('sqn_finish_launch')"))
    await db_session.execute(text("INSERT INTO winches (id, registration, squadron_id) VALUES (900, 'Winch 900', 'sqn_finish_launch')"))
    await db_session.execute(text("INSERT INTO operators (service_no, auth_subject, name, squadron_id, qualification_level) VALUES ('op_finish_launch', 'oid_finish_launch', 'Finished launch operator', 'sqn_finish_launch', 'operator')"))
    await db_session.execute(text(f"INSERT INTO day_log (id, squadron_id, winch_id, type, timestamp, operator_sn) VALUES (508, 'sqn_finish_launch', 900, 'cable_check', '{now}', 'op_finish_launch')"))
    await db_session.execute(text(f"INSERT INTO day_log (id, squadron_id, winch_id, type, timestamp, operator_sn) VALUES (509, 'sqn_finish_launch', 900, 'finish_day', '{now}', 'op_finish_launch')"))
    await db_session.commit()

    payload = {
        "squadron_id": "sqn_finish_launch",
        "winch_id": 900,
        "operator_sn": "op_finish_launch",
        "drum": "left",
        "is_burn": False,
    }

    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
        response = await ac.post("/launches", json=payload)

    assert response.status_code == 400
    assert response.json()["detail"] == "The day has already been finished; no further launches can be recorded."
    result = await db_session.execute(text("SELECT COUNT(*) FROM launches WHERE winch_id = 900"))
    assert result.scalar() == 0


@pytest.mark.asyncio
async def test_create_launch_finish_day_from_different_day_does_not_block(db_session):
    now = datetime.now(timezone.utc)
    yesterday = (now - timedelta(days=1)).isoformat()
    current_day = now.isoformat()
    await db_session.execute(text("INSERT INTO squadrons (id) VALUES ('sqn_old_finish_launch')"))
    await db_session.execute(text("INSERT INTO winches (id, registration, squadron_id) VALUES (901, 'Winch 901', 'sqn_old_finish_launch')"))
    await db_session.execute(text("INSERT INTO operators (service_no, auth_subject, name, squadron_id, qualification_level) VALUES ('op_old_finish_launch', 'oid_old_finish_launch', 'Old finished launch operator', 'sqn_old_finish_launch', 'operator')"))
    await db_session.execute(text(f"INSERT INTO day_log (id, squadron_id, winch_id, type, timestamp, operator_sn) VALUES (510, 'sqn_old_finish_launch', 901, 'finish_day', '{yesterday}', 'op_old_finish_launch')"))
    await db_session.execute(text(f"INSERT INTO day_log (id, squadron_id, winch_id, type, timestamp, operator_sn) VALUES (511, 'sqn_old_finish_launch', 901, 'cable_check', '{current_day}', 'op_old_finish_launch')"))
    await db_session.commit()

    payload = {
        "squadron_id": "sqn_old_finish_launch",
        "winch_id": 901,
        "operator_sn": "op_old_finish_launch",
        "drum": "left",
        "is_burn": False,
    }

    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
        response = await ac.post("/launches", json=payload)

    assert response.status_code == 201


@pytest.mark.asyncio
async def test_delete_launch_success(db_session):
    await db_session.execute(text("INSERT INTO squadrons (id) VALUES ('sqn5')"))
    await db_session.execute(text("INSERT INTO winches (id, registration, squadron_id) VALUES (890, 'Winch 890', 'sqn5')"))
    await db_session.execute(text("INSERT INTO operators (service_no, auth_subject, name, squadron_id, qualification_level) VALUES ('op3', 'oid3', 'Op3', 'sqn5', 'operator')"))
    await db_session.execute(text("INSERT INTO launches (launch_id, squadron_id, winch_id, drum, launch_number, timestamp, operator_sn) VALUES (99, 'sqn5', 890, 'left', 1, '2023-01-01', 'op3')"))
    await db_session.commit()

    async with AsyncClient(transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test") as ac:
        response = await ac.delete("/launches/99")
        assert response.status_code == 204
    
    result = await db_session.execute(text("SELECT COUNT(*) FROM launches WHERE launch_id = 99"))
    assert result.scalar() == 0
