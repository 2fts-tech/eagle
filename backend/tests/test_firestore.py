"""What a transaction saves, and what happens when the database does not answer."""
import asyncio
import os
import time
from unittest.mock import Mock

import grpc
import pytest
from google.api_core import exceptions as google
from google.auth.credentials import AnonymousCredentials
from google.cloud.firestore import AsyncClient
from google.cloud.firestore_v1.services.firestore.transports import FirestoreGrpcAsyncIOTransport

from core.errors import DatabaseUnavailable, Forbidden
from database.firestore import TransactionRunner

PATH = "winches/1"


class Counter:
    """Stands in for the repositories."""

    def __init__(self, client, tx):
        self._ref = client.document(PATH)
        self._tx = tx

    async def get(self) -> int:
        return (await self._ref.get(transaction=self._tx)).get("n") or 0

    def set(self, n: int) -> None:
        self._tx.set(self._ref, {"n": n})


async def saved(db) -> dict | None:
    return (await db.document(PATH).get()).to_dict()


@pytest.mark.asyncio
async def test_a_run_returns_the_result_and_saves_the_writes(db):
    async def fn(counter):
        counter.set(1)
        return "done"

    assert await TransactionRunner(Counter).run(fn) == "done"
    assert await saved(db) == {"n": 1}


@pytest.mark.asyncio
async def test_it_uses_the_database_named_in_the_settings(db, monkeypatch):
    monkeypatch.setattr("database.firestore.DATABASE", "pr-1")

    async def fn(counter):
        counter.set(1)

    await TransactionRunner(Counter).run(fn)

    assert await saved(AsyncClient(project="demo-tests", database="pr-1")) == {"n": 1}
    assert await saved(db) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [Forbidden("no"), ZeroDivisionError("bug"), google.PermissionDenied("no")])
async def test_an_error_comes_out_unchanged_and_nothing_is_saved(error, db):
    async def fn(counter):
        counter.set(1)
        raise error

    with pytest.raises(type(error)) as raised:
        await TransactionRunner(Counter).run(fn)

    assert raised.value is error
    assert await saved(db) is None


@pytest.mark.asyncio
async def test_a_cancelled_request_saves_nothing(db):
    started = asyncio.Event()

    async def fn(counter):
        counter.set(1)
        started.set()
        await asyncio.sleep(0.5)

    request = asyncio.create_task(TransactionRunner(Counter).run(fn))
    await started.wait()
    request.cancel()

    with pytest.raises(asyncio.CancelledError):
        await request
    await asyncio.sleep(1)
    assert await saved(db) is None


@pytest.mark.asyncio
async def test_a_run_past_the_time_limit_saves_nothing(db):
    async def fn(counter):
        counter.set(1)
        await asyncio.sleep(1)

    with pytest.raises(DatabaseUnavailable):
        await TransactionRunner(Counter, time_limit=0.5).run(fn)

    await asyncio.sleep(1)
    assert await saved(db) is None


@pytest.mark.asyncio
async def test_a_run_refused_while_reading_runs_again(db):
    """Google's servers do this in about one clash in fifty. The emulator never does."""
    tries = 0

    async def fn(counter):
        nonlocal tries
        tries += 1
        counter.set(tries)
        if tries == 1:
            raise google.Aborted("Aborted due to cross-transaction contention")
        return "done"

    assert await TransactionRunner(Counter).run(fn) == "done"
    assert await saved(db) == {"n": 2}


def chained(cause: Exception) -> Exception:
    """The library reports an outage like this."""
    error = ValueError("The transaction has no transaction ID, so it cannot be rolled back.")
    error.__context__ = cause
    return error


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [
    google.ServiceUnavailable("down"),
    google.DeadlineExceeded("slow"),
    google.Aborted("clash"),
    google.ResourceExhausted("quota"),
    google.RetryError("gave up", cause=None),
    chained(google.ServiceUnavailable("down")),
], ids=lambda error: type(error).__name__)
async def test_an_outage_is_reported_as_one(error, db):
    async def fn(counter):
        raise error

    with pytest.raises(DatabaseUnavailable):
        await TransactionRunner(Counter).run(fn)


@pytest.mark.asyncio
async def test_a_run_works_again_after_an_outage(db, monkeypatch):
    emulator = os.environ["FIRESTORE_EMULATOR_HOST"].split(":")

    async def copy(source, target):
        while data := await source.read(65536):
            target.write(data)

    async def forward(reader, writer):
        up_reader, up_writer = await asyncio.open_connection(*emulator)
        await asyncio.gather(copy(reader, up_writer), copy(up_reader, writer))

    # A port that nothing answers on, until it is started again below.
    database = await asyncio.start_server(forward, "127.0.0.1", 0)
    port = database.sockets[0].getsockname()[1]
    database.close()
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", f"127.0.0.1:{port}")
    runner = TransactionRunner(Counter, time_limit=1)

    start = time.monotonic()
    with pytest.raises(DatabaseUnavailable):
        await runner.read(Counter.get)
    assert time.monotonic() - start < 2

    database = await asyncio.start_server(forward, "127.0.0.1", port)
    for _ in range(10):
        try:
            assert await runner.read(Counter.get) == 0
            break
        except DatabaseUnavailable:
            pass
    else:
        pytest.fail("Did not connect again")
    database.close()


@pytest.mark.asyncio
@pytest.mark.parametrize("on_emulator", [True, False])
async def test_the_wait_before_connecting_again_is_capped(on_emulator, monkeypatch):
    """Otherwise it grows to two minutes, and SR-016 allows 30 seconds. A new client does not shorten it."""
    insecure_channel = grpc.aio.insecure_channel
    open_channel = Mock(side_effect=insecure_channel)
    monkeypatch.setattr(grpc.aio, "insecure_channel", open_channel)
    monkeypatch.setattr(FirestoreGrpcAsyncIOTransport, "create_channel", open_channel)
    credentials = None
    if not on_emulator:
        monkeypatch.delenv("FIRESTORE_EMULATOR_HOST")
        credentials = AnonymousCredentials()
        open_channel.side_effect = lambda target, credentials, options: insecure_channel(target, options=options)

    assert AsyncClient(project="demo-tests", credentials=credentials)._firestore_api

    assert ("grpc.max_reconnect_backoff_ms", 5000) in open_channel.call_args.kwargs["options"]


@pytest.mark.asyncio
async def test_ten_at_once_lose_no_update(db):
    runner = TransactionRunner(Counter)

    async def add_one(counter):
        counter.set(await counter.get() + 1)

    results = await asyncio.gather(*(runner.run(add_one) for _ in range(10)), return_exceptions=True)

    failed = [result for result in results if result is not None]
    assert all(isinstance(result, DatabaseUnavailable) for result in failed)
    assert len(failed) < 10
    assert await saved(db) == {"n": 10 - len(failed)}


@pytest.mark.asyncio
async def test_a_read_cannot_write(db):
    async def fn(counter):
        counter.set(1)

    with pytest.raises(ValueError, match="read-only"):
        await TransactionRunner(Counter).read(fn)
    assert await saved(db) is None
