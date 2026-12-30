"""Falhas comuns a todas as rotas (contracts/http-api.md). Rotas só existem aqui."""

import json
import logging
from collections.abc import Iterator

import pytest
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient
from pydantic import Field
from sqlalchemy import Engine, create_engine, text

from app.core.logging import JsonFormatter
from app.core.schemas import InputModel
from tests.integration.accounts import Outbox
from tests.integration.conftest import ORIGIN, MakeApp

LOCK_KEY = 910_001
SECRET = "segredo-interno cliente@exemplo.com"


class Line(InputModel):
    name: str


class Item(InputModel):
    name: str
    tags: list[str] = []
    long_text: str = Field(default="", max_length=10_000)
    lines: list[Line] = []


def build_router(engine: Engine) -> APIRouter:
    router = APIRouter(prefix="/api/v1/__test__")

    @router.post("/items", status_code=201)
    def create(item: Item) -> dict[str, str]:
        return {"status": "ok"}

    @router.get("/items/{item_id}")
    def read(item_id: str) -> dict[str, str]:
        return {"status": "ok"}

    def run(*statements: str) -> None:
        with engine.begin() as connection:
            for statement in statements:
                connection.execute(text(statement))

    @router.get("/busy")
    def busy() -> None:
        run("set local lock_timeout = '100ms'", f"select pg_advisory_xact_lock({LOCK_KEY})")

    @router.get("/slow")
    def slow() -> None:
        run("set local statement_timeout = '50ms'", "select pg_sleep(1)")

    @router.get("/database-down")
    def database_down() -> None:
        down = create_engine("postgresql+psycopg://x:x@127.0.0.1:1/x")
        with down.connect():
            pass

    @router.get("/crash")
    def crash() -> None:
        raise RuntimeError(SECRET)

    @router.get("/sql-bug")
    def sql_bug() -> None:
        run("select senha from tabela_que_nao_existe")

    return router


@pytest.fixture
def app(make_app: MakeApp, app_engine: Engine) -> FastAPI:
    application = make_app()
    application.include_router(build_router(app_engine))
    return application


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    client = TestClient(app, raise_server_exceptions=False, headers={"Origin": ORIGIN})
    yield client
    client.close()


def post(client: TestClient, payload: object) -> tuple[int, dict]:
    response = client.post("/api/v1/__test__/items", json=payload)
    return response.status_code, response.json()


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        ({}, "name"),
        ({"name": 1}, "name"),
        ({"name": "ok", "surprise": "x"}, "surprise"),
        ({"name": "a\x00b"}, "name"),
        ({"name": "ok", "tags": ["a", "b\x00"]}, "tags"),
        ({"name": "x" * 5001}, "name"),
        ({"name": "ok", "tags": ["x" * 5001]}, "tags.0"),
        ({"name": "ok", "long_text": "x" * 10_001}, "long_text"),
        ({"name": "ok", "lines": [{"name": "x" * 5001}]}, "lines.0.name"),
    ],
)
def test_invalid_input_is_422_and_names_the_field(
    client: TestClient, payload: dict, field: str
) -> None:
    status, body = post(client, payload)

    assert status == 422
    assert body["code"] == "validation_error"
    assert body["errors"][0]["field"] == field
    assert body["request_id"]


@pytest.mark.parametrize(
    "payload",
    [{"name": "x" * 5000}, {"name": "ok", "long_text": "x" * 6000}],
)
def test_input_at_the_limit_is_accepted(client: TestClient, payload: dict) -> None:
    assert post(client, payload)[0] == 201


def test_error_does_not_repeat_what_was_sent(client: TestClient) -> None:
    response = client.post("/api/v1/__test__/items", json={"name": "ok", "cpf-123": "privado"})

    assert response.status_code == 422
    assert "privado" not in response.text
    assert response.headers["content-type"] == "application/problem+json"


def test_broken_json_is_422(client: TestClient) -> None:
    response = client.post(
        "/api/v1/__test__/items", content=b"{", headers={"content-type": "application/json"}
    )

    assert response.status_code == 422
    assert response.json()["errors"] == [{"field": "body", "code": "json_invalid"}]


def test_null_character_in_the_address_is_422(client: TestClient) -> None:
    assert client.get("/api/v1/__test__/items/1?q=a%00b").status_code == 422
    assert client.get("/api/v1/__test__/items/a%00b").status_code == 422


def big_body() -> bytes:
    return json.dumps({"name": "x" * 2_000_000}).encode()


def test_body_of_2_mb_is_413(client: TestClient) -> None:
    response = client.post(
        "/api/v1/__test__/items",
        content=big_body(),
        headers={"content-type": "application/json"},
    )

    assert response.status_code == 413
    assert response.json()["code"] == "payload_too_large"


def test_body_of_2_mb_without_content_length_is_413(client: TestClient) -> None:
    body = big_body()
    chunks = (body[start : start + 65_536] for start in range(0, len(body), 65_536))

    response = client.post(
        "/api/v1/__test__/items", content=chunks, headers={"content-type": "application/json"}
    )

    assert "content-length" not in response.request.headers
    assert response.status_code == 413


def test_body_under_1_mb_is_accepted(client: TestClient) -> None:
    assert post(client, {"name": "ok", "tags": ["x" * 5000] * 150})[0] == 201


def test_locked_record_is_409_busy(client: TestClient, owner_engine: Engine) -> None:
    with owner_engine.connect() as holder:
        holder.execute(text("select pg_advisory_xact_lock(:key)"), {"key": LOCK_KEY})

        response = client.get("/api/v1/__test__/busy")

    assert (response.status_code, response.json()["code"]) == (409, "busy")


@pytest.mark.parametrize("route", ["slow", "database-down"])
def test_slow_or_missing_database_is_503(client: TestClient, route: str) -> None:
    response = client.get(f"/api/v1/__test__/{route}")

    assert (response.status_code, response.json()["code"]) == (503, "unavailable")


@pytest.mark.parametrize("route", ["crash", "sql-bug"])
def test_unexpected_error_shows_only_the_request_id(
    client: TestClient, route: str, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.INFO):
        response = client.get(f"/api/v1/__test__/{route}")

    assert response.status_code == 500
    assert set(response.json()) == {"type", "title", "status", "code", "request_id"}
    assert response.json()["code"] == "internal_error"
    assert response.headers["x-content-type-options"] == "nosniff"
    lines = [JsonFormatter().format(record) for record in caplog.records]
    assert any(response.json()["request_id"] in line for line in lines)
    for text_ in [response.text, *lines]:
        assert "segredo" not in text_
        assert "tabela_que_nao_existe" not in text_


def test_unknown_api_route_is_a_problem_404(client: TestClient) -> None:
    response = client.get("/api/v1/nada")

    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


def access_lines(caplog: pytest.LogCaptureFixture) -> list[dict]:
    lines = [json.loads(JsonFormatter().format(record)) for record in caplog.records]
    return [line for line in lines if line["event"] == "request"]


def test_log_has_the_route_template_not_the_path(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.INFO, logger="obraflux"):
        client.get("/api/v1/__test__/items/token-123?k=token-456")
        client.get("/convite/token-789")

    matched, unmatched = access_lines(caplog)
    assert matched["route"] == "/api/v1/__test__/items/{item_id}"
    assert matched["status"] == 200
    assert matched["method"] == "GET"
    assert matched["request_id"]
    assert matched["duration_ms"] >= 0
    assert unmatched["route"] == "unmatched"
    assert "token-" not in json.dumps([matched, unmatched])


def test_uvicorn_access_log_is_off(app: FastAPI) -> None:
    assert logging.getLogger("uvicorn.access").disabled


@pytest.mark.parametrize(
    "body",
    [
        json.dumps({"name": "ok", "tags": [1] * 10_000}).encode(),
        json.dumps({"name": "ok", "k" * 500_000: 1}).encode(),
    ],
    ids=["many-errors", "huge-field-name"],
)
def test_error_answer_stays_small(client: TestClient, body: bytes) -> None:
    response = client.post(
        "/api/v1/__test__/items", content=body, headers={"content-type": "application/json"}
    )

    assert response.status_code == 422
    assert 1 <= len(response.json()["errors"]) <= 20
    assert len(response.content) < 5_000


@pytest.mark.parametrize("body", [b"[" * 100_000, b'{"name":"\xff"}'], ids=["too-deep", "not-utf8"])
def test_unreadable_body_is_422(client: TestClient, body: bytes) -> None:
    response = client.post(
        "/api/v1/__test__/items", content=body, headers={"content-type": "application/json"}
    )

    assert response.status_code == 422
    assert response.json()["errors"] == [{"field": "body", "code": "body_invalid"}]


def _failing(make_app: MakeApp, outbox: Outbox, **environ: str) -> TestClient:
    app: FastAPI = make_app(**environ)
    app.state.mailer = outbox

    @app.get("/api/v1/__test__/broken")
    def broken() -> None:
        raise RuntimeError(SECRET)

    return TestClient(app, raise_server_exceptions=False)


def test_an_unexpected_error_warns_whoever_looks_after_the_system(make_app: MakeApp) -> None:
    outbox = Outbox()
    client = _failing(make_app, outbox, ALERT_EMAIL="dono@exemplo.com")

    first = client.get("/api/v1/__test__/broken").json()
    client.get("/api/v1/__test__/broken")

    # um aviso por hora, sem o texto do erro, que pode ter dado pessoal
    assert [message.to for message in outbox.messages] == ["dono@exemplo.com"]
    assert first["request_id"] in outbox.messages[0].text
    assert "RuntimeError" in outbox.messages[0].text
    assert "segredo-interno" not in outbox.messages[0].text


def test_without_an_address_nobody_is_written_to(make_app: MakeApp) -> None:
    outbox = Outbox()
    assert _failing(make_app, outbox).get("/api/v1/__test__/broken").status_code == 500
    assert outbox.messages == []
