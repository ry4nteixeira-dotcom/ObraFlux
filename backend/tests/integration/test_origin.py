"""SEC-07: quem altera dados precisa vir da própria origem e mandar JSON."""

import pytest
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

from tests.integration.conftest import ORIGIN, MakeApp


@pytest.fixture
def client(make_app: MakeApp) -> TestClient:
    app: FastAPI = make_app()
    router = APIRouter(prefix="/api/v1/__test__")

    @router.api_route("/change", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def change() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(router)
    return TestClient(app, raise_server_exceptions=False)


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
@pytest.mark.parametrize("origin", [None, "https://outro.example", "null", ORIGIN + ".mal"])
def test_change_from_another_origin_is_refused(
    client: TestClient, method: str, origin: str | None
) -> None:
    headers = {} if origin is None else {"Origin": origin}

    response = client.request(method, "/api/v1/__test__/change", headers=headers)

    assert response.status_code == 403
    assert response.json()["code"] == "bad_origin"


def test_change_from_our_origin_passes(client: TestClient) -> None:
    response = client.post("/api/v1/__test__/change", json={}, headers={"Origin": ORIGIN})

    assert response.status_code == 200


def test_reading_needs_no_origin(client: TestClient) -> None:
    assert client.get("/api/v1/__test__/change").status_code == 200


@pytest.mark.parametrize(
    "content_type", ["text/plain", "application/x-www-form-urlencoded", "application/jsonx", ""]
)
def test_a_body_has_to_be_json(client: TestClient, content_type: str) -> None:
    response = client.post(
        "/api/v1/__test__/change",
        content=b"a=1",
        headers={"Origin": ORIGIN, "content-type": content_type},
    )

    assert response.status_code == 422
    assert response.json()["errors"] == [{"field": "body", "code": "json_required"}]


def test_json_with_charset_is_json(client: TestClient) -> None:
    response = client.post(
        "/api/v1/__test__/change",
        content=b"{}",
        headers={"Origin": ORIGIN, "content-type": "application/json; charset=utf-8"},
    )

    assert response.status_code == 200
