"""Rotas das contas (docs/API.md)."""

from uuid import UUID

from fastapi import APIRouter

from app.core.auth import Admin, Db, Office, Pages
from app.core.schemas import Day, Search
from app.modules.finance import service
from app.modules.finance.schemas import (
    CancelIn,
    Direction,
    EntriesOut,
    EntryChange,
    EntryIn,
    EntryOut,
    NewEntriesOut,
    PayIn,
    SplitIn,
    StatusFilter,
)

router = APIRouter(prefix="/api/v1/finance/entries")


@router.get("")
def list_entries(
    actor: Office,
    db: Db,
    pages: Pages,
    direction: Direction | None = None,
    status: StatusFilter | None = None,
    project_id: UUID | None = None,
    stage_id: UUID | None = None,
    due_from: Day | None = None,
    due_to: Day | None = None,
    search: Search = "",
) -> EntriesOut:
    return service.entries(
        db, actor, direction, status, project_id, stage_id, due_from, due_to, search, pages
    )


@router.post("", status_code=201)
def create_entry(data: EntryIn, actor: Office, db: Db) -> NewEntriesOut:
    return NewEntriesOut(entries=service.create(db, actor, data))


@router.get("/{entry_id}")
def read_entry(entry_id: UUID, actor: Office, db: Db) -> EntryOut:
    return service.read(db, actor, entry_id)


@router.patch("/{entry_id}")
def change_entry(entry_id: UUID, data: EntryChange, actor: Office, db: Db) -> EntryOut:
    return service.update(db, actor, entry_id, data)


@router.post("/{entry_id}/pay")
def pay_entry(entry_id: UUID, data: PayIn, actor: Admin, db: Db) -> EntryOut:
    return service.pay(db, actor, entry_id, data)


@router.post("/{entry_id}/unpay")
def unpay_entry(entry_id: UUID, actor: Admin, db: Db) -> EntryOut:
    return service.unpay(db, actor, entry_id)


@router.post("/{entry_id}/cancel")
def cancel_entry(entry_id: UUID, data: CancelIn, actor: Admin, db: Db) -> EntryOut:
    return service.cancel(db, actor, entry_id, data.reason)


@router.post("/{entry_id}/split", status_code=201)
def split_entry(entry_id: UUID, data: SplitIn, actor: Admin, db: Db) -> EntryOut:
    return service.split(db, actor, entry_id, data)
