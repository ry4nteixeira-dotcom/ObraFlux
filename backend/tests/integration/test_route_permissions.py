"""SEC-09: toda rota da API declara uma permissão ou `public`."""

from fastapi import APIRouter, FastAPI

from app.core.auth import routes_without_permission
from tests.integration.conftest import MakeApp


def test_every_route_declares_a_permission(make_app: MakeApp) -> None:
    app: FastAPI = make_app(DIAG_ENABLED="true")

    assert routes_without_permission(app) == []


def test_the_check_catches_a_route_that_forgot(make_app: MakeApp) -> None:
    app: FastAPI = make_app()
    router = APIRouter(prefix="/api/v1/__test__")

    @router.post("/open-by-mistake")
    def forgot() -> None:
        return None

    app.include_router(router)

    assert routes_without_permission(app) == ["POST /api/v1/__test__/open-by-mistake"]
