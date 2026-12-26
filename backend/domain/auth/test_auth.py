"""Every endpoint except /health needs a bearer token."""
import re

import pytest
from fastapi.routing import APIRoute
from httpx import ASGITransport, AsyncClient

from auth import get_current_principal, get_refreshed_principal
from main import app

ROUTES = [
    (method, route.path)
    for route in app.routes if isinstance(route, APIRoute) and route.path != "/health"
    for method in sorted(route.methods)
]


@pytest.mark.asyncio
@pytest.mark.parametrize(("method", "path"), ROUTES)
async def test_a_request_without_a_token_is_refused(method, path):
    app.dependency_overrides.pop(get_current_principal)
    app.dependency_overrides.pop(get_refreshed_principal)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.request(method, re.sub(r"{\w+}", "1", path))

    assert (response.status_code, response.json()) == (401, {"detail": "Bearer token required"})
