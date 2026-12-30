"""Clientes: cadastrar, buscar e arquivar (RF-05)."""

from collections.abc import Collection
from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.core.auth import Paging
from app.core.errors import AppError
from app.core.search import contains
from app.modules.clients.models import Client
from app.modules.clients.schemas import (
    ClientChange,
    ClientIn,
    ClientOut,
    ClientRef,
    ClientsOut,
)
from app.modules.identity.service import Actor


def _out(client: Client) -> ClientOut:
    return ClientOut(
        id=client.id,
        name=client.name,
        document=client.document,
        email=client.email,
        phone=client.phone,
        address=client.address,
        notes=client.notes,
        archived=client.archived_at is not None,
    )


def _find(db: Session, company: UUID, client_id: UUID) -> Client:
    found = db.scalar(
        select(Client).where(Client.id == client_id, Client.organization_id == company)
    )
    if found is None:
        raise AppError(404, "not_found")
    return found


def create(db: Session, actor: Actor, data: ClientIn) -> ClientOut:
    values = {field: value or None for field, value in data.model_dump(exclude={"id"}).items()}
    client = Client(id=data.id or uuid4(), organization_id=actor.company, **values)
    db.add(client)
    db.flush()
    return _out(client)


def read(db: Session, actor: Actor, client_id: UUID) -> ClientOut:
    return _out(_find(db, actor.company, client_id))


def update(db: Session, actor: Actor, client_id: UUID, data: ClientChange) -> ClientOut:
    client = _find(db, actor.company, client_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(client, field, value or None)
    client.updated_at = datetime.now(UTC)
    db.flush()
    return _out(client)


def archive(db: Session, actor: Actor, client_id: UUID, archived: bool) -> ClientOut:
    client = _find(db, actor.company, client_id)
    if archived != (client.archived_at is not None):
        client.archived_at = datetime.now(UTC) if archived else None
    db.flush()
    return _out(client)


def clients(db: Session, actor: Actor, search: str, archived: bool, pages: Paging) -> ClientsOut:
    where = [
        Client.organization_id == actor.company,
        Client.archived_at.is_not(None) if archived else Client.archived_at.is_(None),
    ]
    if search:
        where.append(contains(search, Client.name, Client.email, Client.phone, Client.document))
    total = db.scalar(select(func.count()).select_from(Client).where(*where))
    rows = db.scalars(
        select(Client)
        .where(*where)
        .order_by(func.lower(Client.name), Client.id)
        .limit(pages.page_size)
        .offset(pages.offset)
    )
    return ClientsOut(
        items=[_out(row) for row in rows],
        total=total or 0,
        page=pages.page,
        page_size=pages.page_size,
    )


# o que os outros módulos pedem


def for_new_work(db: Session, company: UUID, client_id: UUID) -> ClientRef:
    """Cliente arquivado não entra em orçamento novo (RF-05)."""
    client = _find(db, company, client_id)
    if client.archived_at is not None:
        raise AppError(409, "client_archived")
    return ClientRef(id=client.id, name=client.name, email=client.email)


def refs(db: Session, company: UUID, ids: Collection[UUID]) -> dict[UUID, ClientRef]:
    rows = db.execute(
        select(Client.id, Client.name, Client.email).where(
            Client.organization_id == company, Client.id.in_(ids)
        )
    )
    return {row.id: ClientRef(id=row.id, name=row.name, email=row.email) for row in rows}


def ids_named(company: UUID, term: str) -> Select[UUID]:
    """Para filtrar outra lista pelo nome do cliente, na mesma consulta."""
    return select(Client.id).where(Client.organization_id == company, contains(term, Client.name))
