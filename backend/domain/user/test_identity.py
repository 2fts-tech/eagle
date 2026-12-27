import pytest

from domain.user.identity import fetch_clerk_profile


@pytest.mark.asyncio
async def test_clerk_provisioning_uses_first_and_last_name_not_username(monkeypatch):
    class MockResponse:
        status_code = 200

        def json(self):
            return {
                "first_name": "Jane",
                "last_name": "Smith",
                "username": "jsmith123",
                "public_metadata": {
                    "operator_sn": "OFF-1001",
                    "squadron_id": "123 VGS",
                },
            }

    class MockClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def get(self, *args, **kwargs):
            return MockResponse()

    monkeypatch.setenv("CLERK_SECRET_KEY", "test-secret")
    monkeypatch.setattr("domain.user.identity.httpx.AsyncClient", lambda **kwargs: MockClient())

    user = await fetch_clerk_profile("user_123")

    assert user.name == "Jane Smith"
