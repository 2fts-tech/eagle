"""Nobody can reach the database from a browser, signed in or not."""
import os

import httpx
import jwt
import pytest

DOCUMENTS = (
    f"http://{os.environ['FIRESTORE_EMULATOR_HOST']}/v1/projects/demo-tests/databases/(default)/documents"
)
# The emulator accepts an unsigned token as someone signed in on the web.
WEB_USER = jwt.encode({"sub": "user_1", "user_id": "user_1", "aud": "demo-tests"}, key=None, algorithm="none")


@pytest.mark.asyncio
@pytest.mark.parametrize("headers", [{}, {"Authorization": f"Bearer {WEB_USER}"}], ids=["signed-out", "signed-in"])
@pytest.mark.parametrize(("method", "path", "body"), [
    pytest.param("GET", "/users/OP-1", None, id="read"),
    pytest.param("GET", "/users", None, id="list"),
    pytest.param("PATCH", "/users/OP-1", {"fields": {"name": {"stringValue": "Mallory"}}}, id="write"),
    pytest.param("DELETE", "/winches/1/days/2026-06-06", None, id="delete-inside-a-winch"),
])
async def test_the_web_is_refused(method, path, body, headers, db):
    await db.document("users/OP-1").set({"name": "Jane"})

    async with httpx.AsyncClient() as http:
        response = await http.request(method, DOCUMENTS + path, json=body, headers=headers)

    assert response.status_code == 403
    assert (await db.document("users/OP-1").get()).to_dict() == {"name": "Jane"}
