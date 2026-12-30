"""Conexão, contexto do RLS e verificação do papel do banco (SEC-03)."""

from dataclasses import dataclass
from typing import Any
from uuid import UUID

from sqlalchemy import Connection, Engine, create_engine, event, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.orm import DeclarativeBase, Session, SessionTransaction, sessionmaker


class UnsafeDatabaseRole(RuntimeError):
    """O papel conectado consegue escapar do RLS."""


@dataclass(frozen=True)
class RequestContext:
    user_id: UUID | None  # nulo quando o pedido chega por um link, sem conta aberta
    organization_id: UUID | None


class Base(DeclarativeBase):
    """Base das tabelas. O esquema é criado pelas migrações, nunca por aqui."""


class AppSession(Session):
    pass


def sqlalchemy_url(url: str) -> URL:
    """Aceita o formato dos provedores (postgresql://) e usa o driver psycopg 3."""
    parsed = make_url(url)
    if parsed.drivername in ("postgresql", "postgres"):
        parsed = parsed.set(drivername="postgresql+psycopg")
    return parsed


def create_app_engine(database_url: str, pool_size: int = 5) -> Engine:
    connect_args: dict[str, Any] = {
        "connect_timeout": 10,
        # o pooler do Neon, em modo transação, não garante comandos preparados
        "prepare_threshold": None,
    }
    return create_engine(
        sqlalchemy_url(database_url),
        pool_size=pool_size,
        max_overflow=0 if pool_size == 1 else 5,
        pool_timeout=5,
        pool_pre_ping=True,
        hide_parameters=True,  # erros não carregam dados pessoais para o log (SEC-11)
        connect_args=connect_args,
    )


# Papéis que o conectado pode assumir (ele mesmo ou por participação).
ROLE_CHECK = text(
    """
    select
      exists (select 1 from pg_roles r
              where r.rolsuper and pg_has_role(current_user, r.oid, 'MEMBER')) as superuser,
      exists (select 1 from pg_roles r
              where r.rolbypassrls and pg_has_role(current_user, r.oid, 'MEMBER')) as bypass,
      exists (select 1 from pg_class c
              join pg_namespace n on n.oid = c.relnamespace
              where c.relkind in ('r', 'p')
                and n.nspname not in ('pg_catalog', 'information_schema')
                and n.nspname not like 'pg\\_%'
                and pg_has_role(current_user, c.relowner, 'MEMBER')) as owner
    """
)


def check_role(engine: Engine) -> None:
    with engine.connect() as connection:
        found = connection.execute(ROLE_CHECK).one()
    if found.superuser:
        reason = "é superusuário ou pode assumir um"
    elif found.bypass:
        reason = "tem BYPASSRLS ou pode assumir um papel que tem"
    elif found.owner:
        reason = "é dono de tabela ou membro do dono"
    else:
        return
    raise UnsafeDatabaseRole(f"O papel do banco {reason}. Use obraflux_app em DATABASE_URL.")


def create_session_factory(engine: Engine) -> sessionmaker[AppSession]:
    """Para uma sessão com contexto: factory(info={"context": RequestContext(...)})."""
    return sessionmaker(engine, class_=AppSession)


SET_CONTEXT = text(
    "select set_config('app.user_id', :user_id, true), set_config('app.org_id', :org_id, true)"
)


def _context_values(context: RequestContext) -> dict[str, str]:
    return {
        "user_id": str(context.user_id or ""),
        "org_id": str(context.organization_id or ""),
    }


def set_context(session: Session, user_id: UUID | None, organization_id: UUID | None) -> None:
    """Define quem pede e em que empresa, no meio de uma transação já aberta."""
    context = RequestContext(user_id, organization_id)
    session.info["context"] = context  # uma segunda transação também recebe
    session.execute(SET_CONTEXT, _context_values(context))


@event.listens_for(AppSession, "after_begin")
def _apply_context(
    session: Session, transaction: SessionTransaction, connection: Connection
) -> None:
    context: RequestContext | None = session.info.get("context")
    if context is None:
        return
    connection.execute(SET_CONTEXT, _context_values(context))
