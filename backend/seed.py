"""Adds the squadrons, winches and users in a JSON file: python seed.py database/seed.json

Anything already saved is left as it is, so this can be run again at any time.
"""
import asyncio
import json
import sys
from pathlib import Path
from typing import Any

from database.documents import from_document
from database.firestore import TransactionRunner
from domain.repositories import Repos
from domain.user.entities import NewUser
from domain.winch.entities import Winch


async def seed(tx: TransactionRunner[Repos], data: dict[str, Any]) -> int:
    """Save what is missing, or nothing if the file has a mistake. Returns how many records were added."""
    squadrons = data.get("squadrons", [])
    winches = [from_document(Winch, fields, id=winch_id) for winch_id, fields in data.get("winches", {}).items()]
    users = [from_document(NewUser, fields, service_no=number) for number, fields in data.get("users", {}).items()]

    async def add_missing(repos: Repos) -> int:
        new_squadrons = [squadron_id for squadron_id in squadrons if not await repos.squadrons.exists(squadron_id)]
        for squadron_id in {record.squadron_id for record in (*winches, *users)} - set(squadrons):
            if not await repos.squadrons.exists(squadron_id):
                raise ValueError(f"There is no squadron called {squadron_id}")
        new_winches = [winch for winch in winches if await repos.winches.get(winch.id) is None]
        saved_users = {user.service_no for user in await repos.users.list_by_service_no(user.service_no for user in users)}
        new_users = [user for user in users if user.service_no not in saved_users]

        for squadron_id in new_squadrons:
            await repos.squadrons.add(squadron_id)
        for winch in new_winches:
            await repos.winches.add(winch)
        for user in new_users:
            await repos.users.add(user)
        return len(new_squadrons) + len(new_winches) + len(new_users)

    return await tx.run(add_missing)


if __name__ == "__main__":
    file = Path(sys.argv[1])
    added = asyncio.run(seed(TransactionRunner(Repos), json.loads(file.read_text())))
    print(f"{file.name}: added {added} records")
