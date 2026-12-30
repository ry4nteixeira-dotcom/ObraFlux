"""Monta a aplicação. Rodar: uvicorn app.main:create_app --factory"""

import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, Request
from pydantic import BaseModel
from sqlalchemy import Engine, text

from app.core.alerts import ErrorAlert
from app.core.auth import public
from app.core.config import ConfigError, Settings, load_settings
from app.core.db import check_role, create_app_engine, create_session_factory
from app.core.email import ConsoleMailer, DisabledMailer, Mailer, ResendMailer
from app.core.errors import register_error_handlers
from app.core.links import PublicLinks
from app.core.logging import configure_logging, log
from app.core.middleware import add_middlewares
from app.core.security import hash_password
from app.core.static import serve_interface
from app.core.totp import TwoFactor
from app.modules.budgets.public_router import router as proposals_router
from app.modules.budgets.router import addenda_router
from app.modules.budgets.router import router as budgets_router
from app.modules.clients.router import router as clients_router
from app.modules.finance.router import router as finance_router
from app.modules.identity.router import router as identity_router
from app.modules.identity.team_router import router as team_router
from app.modules.identity.throttle import Throttle
from app.modules.projects.router import router as projects_router
from app.modules.reports.router import router as reports_router
from app.modules.workforce.router import router as workforce_router

# `npm run build` grava aqui
INTERFACE_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"


class Health(BaseModel):
    status: str
    version: str


class Diagnosis(BaseModel):
    status: str
    client: str | None
    x_forwarded_for: str | None


def _milliseconds(started: float) -> float:
    return round((time.perf_counter() - started) * 1000, 1)


def _measure_startup(engine: Engine) -> None:
    started = time.perf_counter()
    hash_password("senha usada só para medir a subida")
    password_hash_ms = _milliseconds(started)
    started = time.perf_counter()
    with engine.connect() as connection:
        connection.execute(text("select 1"))
    log("startup", password_hash_ms=password_hash_ms, database_query_ms=_milliseconds(started))


def _operation_routes(settings: Settings, engine: Engine) -> APIRouter:
    router = APIRouter(prefix="/api/v1")

    @router.get("/health", dependencies=[Depends(public)])
    def health() -> Health:
        # sem consultar o banco, para não impedir o Neon de suspender
        return Health(status="ok", version=settings.version)

    if settings.diag_enabled:

        @router.get("/diag", dependencies=[Depends(public)])
        def diag(request: Request) -> Diagnosis:
            with engine.connect() as connection:
                connection.execute(text("select 1"))
            forwarded = request.headers.getlist("x-forwarded-for")
            return Diagnosis(
                status="ok",
                client=request.client.host if request.client else None,
                x_forwarded_for=", ".join(forwarded) or None,
            )

    return router


def _mailer(settings: Settings) -> Mailer:
    if settings.resend_api_key and settings.email_from:
        return ResendMailer(settings.resend_api_key.get_secret_value(), settings.email_from)
    return DisabledMailer() if settings.app_env == "production" else ConsoleMailer()


def create_app(settings: Settings | None = None, interface_dir: Path | None = None) -> FastAPI:
    settings = settings or load_settings()
    configure_logging()
    interface_dir = interface_dir or INTERFACE_DIR
    built = (interface_dir / "index.html").is_file()
    production = settings.app_env == "production"
    if production and not built:
        # publicar sem a interface deixaria o site em branco com a saúde em dia
        raise ConfigError("Interface compilada ausente: rode `npm run build` na pasta frontend.")
    engine = create_app_engine(settings.database_url.get_secret_value())

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            check_role(engine)  # recusa subir com papel que escapa do RLS (SEC-03)
            _measure_startup(engine)
            yield
        finally:
            engine.dispose()

    app = FastAPI(
        title="ObraFlux",
        lifespan=lifespan,
        docs_url=None if production else "/docs",
        redoc_url=None,
        openapi_url=None if production else "/openapi.json",
    )
    app.state.engine = engine
    app.state.settings = settings
    app.state.sessions = create_session_factory(engine)
    app.state.throttle = Throttle(engine, settings.throttle_key.get_secret_value())
    app.state.links = PublicLinks(settings.public_link_key.get_secret_value())
    app.state.two_factor = TwoFactor(settings.public_link_key.get_secret_value())
    app.state.mailer = _mailer(settings)
    app.state.alert = ErrorAlert(settings.alert_email)
    register_error_handlers(app)
    add_middlewares(app, production, settings.app_origin)
    app.include_router(_operation_routes(settings, engine))
    for router in (
        identity_router,
        team_router,
        clients_router,
        budgets_router,
        proposals_router,
        projects_router,
        addenda_router,
        finance_router,
        reports_router,
        workforce_router,
    ):
        app.include_router(router)
    if built:
        serve_interface(app, interface_dir)
    return app
