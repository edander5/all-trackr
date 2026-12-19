import asyncio

from httpx import ASGITransport, AsyncClient

from app.main import app


def test_health():
    origin = "http://localhost:5173"

    async def request_health():
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            return await client.get("/api/health", headers={"Origin": origin})

    response = asyncio.run(request_health())

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert "access-control-allow-origin" not in response.headers
