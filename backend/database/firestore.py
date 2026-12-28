"""Connects to Firestore and runs transactions. Only this file and the repositories use Google's library."""
import asyncio
import os
import random
from collections.abc import Awaitable, Callable
from typing import Generic, TypeVar

from dotenv import load_dotenv
from google.api_core import exceptions as google
from google.cloud.firestore import AsyncClient, AsyncTransaction, async_transactional
from google.cloud.firestore_v1 import base_client

from core.errors import DatabaseUnavailable

load_dotenv()

PROJECT = os.environ["GOOGLE_CLOUD_PROJECT"]
DATABASE = os.getenv("FIRESTORE_DATABASE") or "(default)"

OUTAGES = (
    google.ServiceUnavailable, google.DeadlineExceeded, google.Aborted, google.ResourceExhausted, google.RetryError,
)

# While the database is down, gRPC waits longer and longer before it connects again, up to two
# minutes. A new client does not help, because clients in one process share their connection.
# The library has no public setting for this. One list is for Google's servers, one for the emulator.
for options in (base_client._DEFAULT_CHANNEL_OPTIONS, base_client._GRPC_MSG_SIZE_OPTIONS):
    options.append(("grpc.max_reconnect_backoff_ms", 5000))

MAX_TRIES = 5  # the same as the library's own limit

Repos = TypeVar("Repos")
Result = TypeVar("Result")


class TransactionRunner(Generic[Repos]):
    """Runs a function as one database transaction. The whole app shares one, because it holds the client."""

    def __init__(self, build_repos: Callable[[AsyncClient, AsyncTransaction], Repos], time_limit: float = 8):
        self._build_repos = build_repos
        self._time_limit = time_limit
        self._client: AsyncClient | None = None

    async def run(self, fn: Callable[[Repos], Awaitable[Result]]) -> Result:
        """Save everything when fn returns, or nothing if it raises or is cancelled.

        fn runs again if something it read has changed, so it must not change
        anything outside itself. If the time limit passes while the save is
        being sent, it may still go through.
        """
        return await self._transact(fn, read_only=False)

    async def read(self, fn: Callable[[Repos], Awaitable[Result]]) -> Result:
        """Run a function that only reads. It sees one moment in time, and holds up nobody who is saving."""
        return await self._transact(fn, read_only=True)

    async def _transact(self, fn: Callable[[Repos], Awaitable[Result]], read_only: bool) -> Result:
        # Made here, not in __init__, because it belongs to the event loop it is made in.
        client = self._client = self._client or AsyncClient(project=PROJECT, database=DATABASE)
        tries = 0

        async def attempt(tx: AsyncTransaction) -> Result:
            nonlocal tries
            if tries:
                # The library tries again at once, so requests that clash would keep clashing.
                await asyncio.sleep(random.uniform(0, 0.5 * 2 ** (tries - 1)))
            tries += 1
            return await fn(self._build_repos(client, tx))

        async def transact() -> Result:
            while True:
                try:
                    return await async_transactional(attempt)(client.transaction(read_only=read_only))
                except google.Aborted:
                    # A clash can make Firestore refuse a read. The library only tries again when it refuses a save.
                    if tries >= MAX_TRIES:
                        raise

        # Not asyncio.timeout, which would also wait for the library to roll back. With the
        # database frozen, that takes over a minute.
        task = asyncio.create_task(transact())
        task.add_done_callback(lambda task: task.cancelled() or task.exception())  # or asyncio logs it as never read
        try:
            done, _ = await asyncio.wait({task}, timeout=self._time_limit)
            if not done:
                raise DatabaseUnavailable("The database took too long to answer")
            return task.result()
        except Exception as error:
            if not _is_outage(error):
                raise
            raise DatabaseUnavailable("The database is unavailable") from error
        finally:
            task.cancel()


def _is_outage(error: BaseException | None) -> bool:
    """The library can hide an outage behind a ValueError about the transaction, so look at what led to it."""
    while error:
        if isinstance(error, (DatabaseUnavailable, *OUTAGES)):
            return True
        error = error.__cause__ or error.__context__
    return False
