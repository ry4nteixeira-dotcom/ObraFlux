from collections.abc import Callable, Iterator
from pathlib import Path
from typing import TYPE_CHECKING

import pytest
from fastapi import FastAPI
from sqlalchemy.engine import URL

from app.core.config import Settings, load_settings
from app.main import create_app

if TYPE_CHECKING:
    from tests.integration.accounts import Outbox

ORIGIN = "http://localhost:5173"
THROTTLE_KEY = "chave-de-teste-" + "x" * 32
PUBLIC_LINK_KEY = "chave-dos-links-" + "y" * 32

MakeSettings = Callable[..., Settings]
MakeApp = Callable[..., FastAPI]


@pytest.fixture
def make_settings(app_url: URL) -> MakeSettings:
    def build(**environ: str) -> Settings:
        base = {
            "DATABASE_URL": app_url.set(drivername="postgresql").render_as_string(
                hide_password=False
            ),
            "APP_ENV": "test",
            "APP_ORIGIN": ORIGIN,
            "THROTTLE_KEY": THROTTLE_KEY,
            "PUBLIC_LINK_KEY": PUBLIC_LINK_KEY,
        }
        return load_settings(base | environ)

    return build


@pytest.fixture
def interface_dir(tmp_path: Path) -> Path:
    """Uma interface compilada de mentira, para os testes não dependerem de `npm run build`."""
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>ObraFlux</title>\n", encoding="utf-8")
    (dist / "assets" / "app-a1b2c3.js").write_text("console.log('ok')\n" * 100, encoding="utf-8")
    return dist


@pytest.fixture
def make_app(make_settings: MakeSettings, interface_dir: Path) -> Iterator[MakeApp]:
    built: list[FastAPI] = []

    def build(interface_dir: Path = interface_dir, **environ: str) -> FastAPI:
        built.append(create_app(make_settings(**environ), interface_dir))
        return built[-1]

    yield build
    for application in built:
        application.state.engine.dispose()


@pytest.fixture
def outbox() -> "Outbox":
    from tests.integration.accounts import Outbox

    return Outbox()


@pytest.fixture
def identity_app(make_app: MakeApp, outbox: "Outbox") -> FastAPI:
    app = make_app(CLIENT_IP_HOPS="1")
    app.state.mailer = outbox
    return app
