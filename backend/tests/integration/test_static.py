"""A API serve a interface compilada, na mesma origem (D-02, RNF-15)."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import ConfigError
from tests.integration.conftest import ORIGIN, MakeApp

FOREVER = "public, max-age=31536000, immutable"
ASSET = "/assets/app-a1b2c3.js"
BROWSER = {"accept": "text/html,application/xhtml+xml"}


@pytest.fixture
def client(make_app: MakeApp) -> TestClient:
    return TestClient(make_app())


@pytest.mark.parametrize("path", ["/", "/index.html", "/obras/123", "/convite/abc_DEF-1"])
def test_every_screen_address_gets_the_page_revalidated_each_time(
    client: TestClient, path: str
) -> None:
    response = client.get(path)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert response.headers["cache-control"] == "no-cache"
    assert "ObraFlux" in response.text
    assert "script-src 'self'" in response.headers["content-security-policy"]


def test_hashed_files_are_kept_for_a_year(client: TestClient) -> None:
    response = client.get(ASSET)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/javascript")
    assert response.headers["cache-control"] == FOREVER


def test_hashed_files_are_compressed(client: TestClient) -> None:
    response = client.get(ASSET, headers={"accept-encoding": "gzip"})

    assert response.headers["content-encoding"] == "gzip"


def test_an_unchanged_page_answers_304_without_losing_the_cache_rule(client: TestClient) -> None:
    etag = client.get("/").headers["etag"]

    response = client.get("/", headers={"if-none-match": etag})

    assert response.status_code == 304
    assert response.headers["cache-control"] == "no-cache"


def test_head_is_answered_like_get(client: TestClient) -> None:
    assert client.head("/").status_code == 200


@pytest.mark.parametrize("path", ["/assets/app-old.js", "/assets/antigo", "/favicon.ico"])
def test_a_missing_file_is_not_answered_with_the_page(client: TestClient, path: str) -> None:
    response = client.get(path, headers=BROWSER)

    assert response.status_code == 404
    assert "cache-control" not in response.headers


@pytest.mark.parametrize("path", ["/api", "/api/", "/api/nada", "/api/v1/nada"])
def test_an_unknown_api_address_is_404_even_from_a_browser(client: TestClient, path: str) -> None:
    response = client.get(path, headers=BROWSER)

    assert response.status_code == 404
    assert response.headers["content-type"] == "application/problem+json"


def test_the_interface_only_answers_reads(client: TestClient) -> None:
    assert client.post("/obras").status_code == 404
    ours = {"Origin": ORIGIN}  # sem ela, a origem é recusada antes (SEC-07)
    # a rota da API continua mandando
    assert client.post("/api/v1/health", headers=ours).status_code == 405


@pytest.mark.parametrize(
    "path", ["/%2e%2e/segredo.txt", "/assets/%2e%2e/%2e%2e/segredo.txt", "/..%2fsegredo.txt"]
)
def test_nothing_outside_the_build_is_served(
    client: TestClient, interface_dir: Path, path: str
) -> None:
    (interface_dir.parent / "segredo.txt").write_text("senha-do-banco", encoding="utf-8")

    response = client.get(path)

    assert response.status_code == 404
    assert "senha-do-banco" not in response.text


def test_the_page_is_not_cached_forever_through_the_assets_folder(client: TestClient) -> None:
    response = client.get("/assets/%2e%2e/index.html")

    assert response.headers.get("cache-control") != FOREVER


def test_without_a_build_the_api_still_runs_in_development(
    make_app: MakeApp, tmp_path: Path
) -> None:
    client = TestClient(make_app(interface_dir=tmp_path / "ausente"))

    assert client.get("/api/v1/health").status_code == 200
    assert client.get("/").status_code == 404


def test_production_refuses_to_start_without_the_build(make_app: MakeApp, tmp_path: Path) -> None:
    with pytest.raises(ConfigError, match="npm run build"):
        make_app(
            interface_dir=tmp_path / "ausente",
            APP_ENV="production",
            APP_ORIGIN="https://obraflux.example",
        )
