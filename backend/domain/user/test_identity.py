import httpx
import pytest

from core.errors import Forbidden
from domain.user.identity import fetch_clerk_profile


@pytest.fixture
def clerk(monkeypatch):
    """Answer as Clerk would for a user with this service number."""
    monkeypatch.setenv("CLERK_SECRET_KEY", "test-secret")
    real_client = httpx.AsyncClient

    def reply_with(service_no: str) -> None:
        reply = httpx.Response(200, json={
            "first_name": "Jane",
            "last_name": "Smith",
            "username": "jsmith123",
            "public_metadata": {"operator_sn": service_no, "squadron_id": "123 VGS"},
        })
        transport = httpx.MockTransport(lambda request: reply)
        monkeypatch.setattr(httpx, "AsyncClient", lambda **options: real_client(transport=transport, **options))

    return reply_with


@pytest.mark.asyncio
async def test_clerk_provisioning_uses_first_and_last_name_not_username(clerk):
    clerk("OFF-1001")

    user = await fetch_clerk_profile("user_123")

    assert user.name == "Jane Smith"


@pytest.mark.asyncio
@pytest.mark.parametrize("service_no", ["OP-A/days/x", "..", "__x__", " "])
async def test_a_service_number_that_cannot_be_saved_counts_as_missing(service_no, clerk):
    clerk(service_no)

    with pytest.raises(Forbidden, match="^Clerk profile is missing first name, last name, operator, or squadron data$"):
        await fetch_clerk_profile("user_123")
