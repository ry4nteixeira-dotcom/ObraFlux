"""Rotas de clientes (docs/API.md)."""

from uuid import UUID

from fastapi import APIRouter

from app.core.auth import Db, Office, Pages
from app.core.schemas import Search
from app.modules.clients import service
from app.modules.clients.schemas import ClientChange, ClientIn, ClientOut, ClientsOut

router = APIRouter(prefix="/api/v1/clients")


@router.get("")
def list_clients(
    actor: Office, db: Db, pages: Pages, search: Search = "", archived: bool = False
) -> ClientsOut:
    return service.clients(db, actor, search, archived, pages)


@router.post("", status_code=201)
def create_client(data: ClientIn, actor: Office, db: Db) -> ClientOut:
    return service.create(db, actor, data)


@router.get("/{client_id}")
def read_client(client_id: UUID, actor: Office, db: Db) -> ClientOut:
    return service.read(db, actor, client_id)


@router.patch("/{client_id}")
def change_client(client_id: UUID, data: ClientChange, actor: Office, db: Db) -> ClientOut:
    return service.update(db, actor, client_id, data)


@router.post("/{client_id}/archive")
def archive_client(client_id: UUID, actor: Office, db: Db) -> ClientOut:
    return service.archive(db, actor, client_id, archived=True)


@router.post("/{client_id}/unarchive")
def unarchive_client(client_id: UUID, actor: Office, db: Db) -> ClientOut:
    return service.archive(db, actor, client_id, archived=False)
