import logging

import pytest
from fastapi.testclient import TestClient

from tests.integration.conftest import MakeApp

UNREACHABLE = "postgresql://obraflux_app:x@127.0.0.1:1/obraflux"
HTTPS = {"APP_ENV": "production", "APP_ORIGIN": "https://obraflux.example"}


def client_for(make_app: MakeApp, **environ: str) -> TestClient:
    return TestClient(make_app(**environ), raise_server_exceptions=False)


def test_health_answers_without_the_database(make_app: MakeApp) -> None:
    client = client_for(make_app, DATABASE_URL=UNREACHABLE, RENDER_GIT_COMMIT="abc123")

    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "abc123"}


@pytest.mark.parametrize("path", ["/api/v1/health", "/api/v1/nada", "/qualquer"])
def test_security_headers_are_always_sent(make_app: MakeApp, path: str) -> None:
    headers = client_for(make_app, **HTTPS).get(path).headers

    policy = dict(
        part.strip().split(" ", 1) for part in headers["content-security-policy"].split(";")
    )
    assert policy["default-src"] == "'self'"
    assert policy["script-src"] == "'self'"
    assert policy["object-src"] == "'none'"
    assert policy["frame-ancestors"] == "'none'"
    assert "unsafe" not in headers["content-security-policy"]
    assert headers["strict-transport-security"] == "max-age=31536000"
    assert headers["x-content-type-options"] == "nosniff"


def test_api_answers_are_not_cached(make_app: MakeApp) -> None:
    assert client_for(make_app).get("/api/v1/health").headers["cache-control"] == "no-store"


def test_large_answers_are_compressed(make_app: MakeApp) -> None:
    app = make_app()

    @app.get("/api/v1/__test__/big")
    def big() -> list[str]:
        return ["orçamento"] * 500

    response = TestClient(app).get("/api/v1/__test__/big", headers={"accept-encoding": "gzip"})

    assert response.headers["content-encoding"] == "gzip"
    assert len(response.json()) == 500


@pytest.mark.parametrize("method", ["GET", "OPTIONS"])
def test_no_cors_header_is_sent(make_app: MakeApp, method: str) -> None:
    response = client_for(make_app).request(
        method,
        "/api/v1/health",
        headers={"origin": "https://outro.example", "access-control-request-method": "GET"},
    )

    assert not [name for name in response.headers if name.startswith("access-control-")]


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_api_documentation_is_off_in_production(make_app: MakeApp, path: str) -> None:
    assert client_for(make_app, **HTTPS).get(path).status_code == 404


def test_api_documentation_is_on_in_development(make_app: MakeApp) -> None:
    client = client_for(make_app, APP_ENV="development")

    assert client.get("/openapi.json").status_code == 200
    docs = client.get("/docs")
    assert docs.status_code == 200
    # a página do Swagger usa script externo, que a CSP bloquearia
    assert "content-security-policy" not in docs.headers


def test_diag_is_404_when_off(make_app: MakeApp) -> None:
    response = client_for(make_app).get("/api/v1/diag")

    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


def test_diag_returns_only_what_arrived_and_logs_none_of_it(
    make_app: MakeApp, caplog: pytest.LogCaptureFixture
) -> None:
    client = client_for(make_app, DIAG_ENABLED="true")

    with caplog.at_level(logging.DEBUG):
        response = client.get(
            "/api/v1/diag",
            headers=[("x-forwarded-for", "203.0.113.9"), ("x-forwarded-for", "198.51.100.7")],
        )

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "client": "testclient",
        "x_forwarded_for": "203.0.113.9, 198.51.100.7",
    }
    assert "203.0.113.9" not in str(
        [record.__dict__ for record in caplog.records if record.name == "obraflux"]
    )


def test_diag_queries_the_database(make_app: MakeApp) -> None:
    client = client_for(make_app, DIAG_ENABLED="true", DATABASE_URL=UNREACHABLE)

    assert client.get("/api/v1/diag").status_code == 503


def test_the_proposal_page_is_not_indexed_nor_leaks_its_address(make_app: MakeApp) -> None:
    with TestClient(make_app()) as client:
        page = client.get("/proposta")
        other = client.get("/entrar")

    assert page.headers["X-Robots-Tag"] == "noindex, nofollow"
    assert page.headers["Referrer-Policy"] == "no-referrer"
    assert "X-Robots-Tag" not in other.headers


def test_the_browser_gives_the_site_no_extra_powers(make_app: MakeApp) -> None:
    headers = client_for(make_app, **HTTPS).get("/api/v1/health").headers
    assert headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert headers["permissions-policy"] == "camera=(), geolocation=(), microphone=(), payment=()"
    assert headers["cross-origin-opener-policy"] == "same-origin"
