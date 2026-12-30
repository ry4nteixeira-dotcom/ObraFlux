"""Sessão da requisição e permissão declarada em toda rota (SEC-04, SEC-09)."""

from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Query, Request, Response
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute, iter_route_contexts

from app.core.config import Settings
from app.core.db import AppSession
from app.core.errors import AppError
from app.core.links import PublicLinks
from app.core.totp import TwoFactor
from app.modules.identity import service
from app.modules.identity.schemas import Role
from app.modules.identity.service import SESSION_LIFETIME, Actor
from app.modules.identity.throttle import Throttle

MARK = "obraflux_permission"


def declares(permission: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    def mark(dependency: Callable[..., Any]) -> Callable[..., Any]:
        setattr(dependency, MARK, permission)
        return dependency

    return mark


@declares("public")
def public() -> None:
    """Rota aberta de propósito. Use em `dependencies=[Depends(public)]`."""


def database(request: Request) -> Iterator[AppSession]:
    """Uma transação por requisição, gravada antes de a resposta sair."""
    with request.app.state.sessions() as session, session.begin():
        yield session


Db = Annotated[AppSession, Depends(database, scope="function")]


def settings_of(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def throttle_of(request: Request) -> Throttle:
    throttle: Throttle = request.app.state.throttle
    return throttle


def links_of(request: Request) -> PublicLinks:
    links: PublicLinks = request.app.state.links
    return links


def two_factor_of(request: Request) -> TwoFactor:
    keys: TwoFactor = request.app.state.two_factor
    return keys


def client_ip(request: Request) -> str:
    """O IP que o proxy da hospedagem informa, nunca o que o visitante escreve (SEC-23)."""
    hops = settings_of(request).client_ip_hops
    if hops:
        chain = ",".join(request.headers.getlist("x-forwarded-for")).split(",")
        if len(chain) >= hops and chain[-hops].strip():
            return chain[-hops].strip()
    return request.client.host if request.client else "unknown"


def _secure(settings: Settings) -> bool:
    return settings.app_origin.startswith("https://")


def cookie_name(settings: Settings) -> str:
    # __Host- exige https: no computador, sem ele
    return "__Host-session" if _secure(settings) else "session"


def session_token(request: Request) -> str | None:
    return request.cookies.get(cookie_name(settings_of(request)))


def set_session_cookie(response: Response, request: Request, token: str) -> None:
    settings = settings_of(request)
    response.set_cookie(
        cookie_name(settings),
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        path="/",
        secure=_secure(settings),
        httponly=True,
        samesite="lax",
    )


def clear_session_cookie(response: Response, request: Request) -> None:
    settings = settings_of(request)
    response.delete_cookie(
        cookie_name(settings), path="/", secure=_secure(settings), httponly=True, samesite="lax"
    )


@declares("signed_in")
def signed_in(request: Request, db: Db) -> Actor:
    token = session_token(request)
    actor = service.resolve_session(db, token) if token else None
    if actor is None:
        raise AppError(401, "unauthenticated")
    return actor


SignedIn = Annotated[Actor, Depends(signed_in)]


def maybe_signed_in(request: Request, db: Db) -> Actor | None:
    """Para o que funciona com ou sem conta aberta. A rota ainda declara `public`."""
    token = session_token(request)
    return service.resolve_session(db, token) if token else None


MaybeSignedIn = Annotated[Actor | None, Depends(maybe_signed_in)]


def require(*roles: Role) -> Callable[..., Actor]:
    """Só quem tem um destes papéis na empresa ativa."""

    @declares(",".join(roles))
    def permission(actor: SignedIn) -> Actor:
        if actor.role not in roles:
            raise AppError(403, "forbidden")
        return actor

    return permission


Owner = Annotated[Actor, Depends(require("owner"))]
Admin = Annotated[Actor, Depends(require("owner", "admin"))]
Office = Annotated[Actor, Depends(require("owner", "admin", "manager"))]
Anyone = Annotated[Actor, Depends(require("owner", "admin", "manager", "field"))]


@dataclass(frozen=True)
class Paging:
    page: int
    page_size: int

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


def paging(
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 50,
) -> Paging:
    return Paging(page, page_size)


Pages = Annotated[Paging, Depends(paging)]


def _declared(dependant: Dependant) -> bool:
    return any(
        getattr(child.call, MARK, None) is not None or _declared(child)
        for child in dependant.dependencies
    )


def routes_without_permission(app: FastAPI) -> list[str]:
    missing = []
    # o FastAPI guarda as rotas incluídas dentro de outro objeto: só assim aparecem todas
    for route in iter_route_contexts(app.routes):
        path = route.path or ""
        if not isinstance(route.original_route, APIRoute) or not path.startswith("/api/"):
            continue
        if not _declared(route.dependant):
            missing += [f"{method} {path}" for method in sorted(route.methods or ())]
    return sorted(missing)
