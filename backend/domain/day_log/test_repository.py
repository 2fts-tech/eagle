from dataclasses import asdict, replace
from datetime import date, datetime, timezone

import pytest
from sqlalchemy import select

from domain.day_log.entities import DayLog, NewDayLog
from domain.day_log.model import Day_Log
from domain.day_log.repository import DayLogRepository


def make_day_log(**overrides) -> Day_Log:
    defaults = dict(
        squadron_id="123 VGS",
        winch_id=1,
        type="sign_on",
        timestamp=datetime.now(timezone.utc),
        operator_sn="12345678",
        trainee=None,
        hours=100.5
    )
    return Day_Log(**{**defaults, **overrides})


@pytest.mark.asyncio
async def test_list_for_day_success(db_session):
    # Arrange: Seed test database
    mock_log_1 = make_day_log(winch_id=1, timestamp=datetime(2026, 6, 6, 9, 15, 0))
    mock_log_2 = make_day_log(winch_id=1, timestamp=datetime(2026, 6, 6, 9, 16, 0))
    mock_log_3 = make_day_log(winch_id=1, timestamp=datetime(2026, 6, 6, 9, 17, 0))
    db_session.add_all([mock_log_1, mock_log_2, mock_log_3])
    await db_session.commit()

    # Act
    result = await DayLogRepository(db_session).list_for_day(1, date(2026, 6, 6))

    # Assert
    assert len(result) == 3
    assert result[0].squadron_id == "123 VGS"


@pytest.mark.asyncio
async def test_list_for_day_is_in_order_of_time_then_id(db_session):
    early, late = datetime(2026, 6, 6, 9, 0, 0), datetime(2026, 6, 6, 10, 0, 0)
    db_session.add_all([
        make_day_log(id=1, winch_id=1, timestamp=late),
        make_day_log(id=3, winch_id=1, timestamp=early),
        make_day_log(id=2, winch_id=1, timestamp=early),
    ])
    await db_session.commit()

    result = await DayLogRepository(db_session).list_for_day(1, date(2026, 6, 6))

    assert [log.id for log in result] == [2, 3, 1]


@pytest.mark.asyncio
async def test_list_for_day_filters_out_other_dates(db_session):
    today_log_1 = make_day_log(winch_id=1, timestamp=datetime(2026, 6, 6, 9, 15, 0))
    today_log_2 = make_day_log(winch_id=1, timestamp=datetime(2026, 6, 6, 12, 30, 0))
    other_day_log = make_day_log(winch_id=1, timestamp=datetime(2026, 6, 5, 18, 45, 0))
    db_session.add_all([today_log_1, other_day_log, today_log_2])
    await db_session.commit()

    result = await DayLogRepository(db_session).list_for_day(1, date(2026, 6, 6))

    assert len(result) == 2
    assert all(log.timestamp.date() == date(2026, 6, 6) for log in result)
    assert {log.timestamp.hour for log in result} == {9, 12}


@pytest.mark.asyncio
async def test_list_for_day_returns_empty_list_when_no_matches(db_session):
    db_session.add_all(
        [
            make_day_log(winch_id=1, timestamp=datetime(2026, 6, 5, 9, 15, 0)),
            make_day_log(winch_id=1, timestamp=datetime(2026, 6, 7, 9, 15, 0)),
        ]
    )
    await db_session.commit()

    result = await DayLogRepository(db_session).list_for_day(1, date(2026, 6, 6))

    assert result == []


@pytest.mark.asyncio
async def test_list_for_day_filters_out_other_winches(db_session):
    winch_1_log_1 = make_day_log(winch_id=1, timestamp=datetime(2026, 6, 6, 9, 15, 0))
    winch_1_log_2 = make_day_log(winch_id=1, timestamp=datetime(2026, 6, 6, 10, 30, 0))
    winch_2_log = make_day_log(winch_id=2, timestamp=datetime(2026, 6, 6, 9, 45, 0))
    db_session.add_all([winch_1_log_1, winch_2_log, winch_1_log_2])
    await db_session.commit()

    result = await DayLogRepository(db_session).list_for_day(1, date(2026, 6, 6))

    assert len(result) == 2
    assert all(log.winch_id == 1 for log in result)
    assert {log.timestamp.hour for log in result} == {9, 10}


@pytest.mark.asyncio
async def test_latest_hours_before_is_the_newest_reading_from_an_earlier_day(db_session):
    db_session.add_all([
        make_day_log(winch_id=1, hours=100.0, timestamp=datetime(2026, 6, 4, 9, 0, 0)),
        make_day_log(winch_id=1, hours=105.5, timestamp=datetime(2026, 6, 5, 23, 59, 59)),
        make_day_log(winch_id=1, hours=106.5, timestamp=datetime(2026, 6, 5, 23, 59, 59)),
        make_day_log(winch_id=1, hours=None, timestamp=datetime(2026, 6, 5, 23, 59, 59)),
        make_day_log(winch_id=1, hours=110.0, timestamp=datetime(2026, 6, 6, 0, 0, 0)),
        make_day_log(winch_id=2, hours=999.0, timestamp=datetime(2026, 6, 5, 10, 0, 0)),
    ])
    await db_session.commit()
    day_logs = DayLogRepository(db_session)

    assert await day_logs.latest_hours_before(1, date(2026, 6, 6)) == 106.5, "the later entry wins a tie"
    assert await day_logs.latest_hours_before(1, date(2026, 6, 4)) is None
    assert await day_logs.latest_hours_before(3, date(2026, 6, 6)) is None


@pytest.mark.asyncio
async def test_add_saves_the_log_and_returns_it_as_given(db_session):
    new_log = NewDayLog(
        squadron_id="123 VGS", winch_id=1, type="cable_check", timestamp=datetime(2026, 6, 6, 9, 0, 0, tzinfo=timezone.utc),
        operator_sn="OFF-1002", trainee="TRN-1", hours=100.5,
    )

    log = await DayLogRepository(db_session).add(new_log)

    # Not read back: the database drops the time zone, which the response needs.
    assert log == DayLog(id=log.id, **asdict(new_log))
    db_session.expire_all()
    saved = (await db_session.scalars(select(Day_Log))).one()
    assert saved.to_entity(DayLog) == replace(log, timestamp=datetime(2026, 6, 6, 9, 0, 0))


@pytest.mark.asyncio
async def test_list_for_squadron_day_covers_every_winch_but_only_that_day(db_session):
    db_session.add_all([
        make_day_log(id=1, timestamp=datetime(2026, 6, 6, 0, 0, 0), hours=None),
        make_day_log(id=2, winch_id=2, timestamp=datetime(2026, 6, 6, 23, 59, 59)),
        make_day_log(id=3, timestamp=datetime(2026, 6, 5, 23, 59, 59)),
        make_day_log(id=4, timestamp=datetime(2026, 6, 7, 0, 0, 0)),
        make_day_log(id=5, squadron_id="456 VGS", timestamp=datetime(2026, 6, 6, 9, 0, 0)),
    ])
    await db_session.commit()

    logs = await DayLogRepository(db_session).list_for_squadron_day("123 VGS", date(2026, 6, 6))

    assert sorted(log.id for log in logs) == [1, 2]
    assert logs[0] == DayLog(id=1, squadron_id="123 VGS", winch_id=1, type="sign_on",
                             timestamp=datetime(2026, 6, 6, 0, 0, 0), operator_sn="12345678", trainee=None, hours=None)


@pytest.mark.asyncio
async def test_delete_for_winches_leaves_other_squadrons_and_winches_alone(db_session):
    db_session.add_all([
        make_day_log(id=1, winch_id=1),
        make_day_log(id=2, winch_id=2),
        make_day_log(id=3, winch_id=3),
        make_day_log(id=4, winch_id=1, squadron_id="456 VGS"),
    ])
    await db_session.commit()

    await DayLogRepository(db_session).delete_for_winches("123 VGS", (1, 2))
    await db_session.commit()

    assert sorted(await db_session.scalars(select(Day_Log.id))) == [3, 4]
