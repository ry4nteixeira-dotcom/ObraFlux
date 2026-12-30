"""Contas a pagar e a receber: lançar, dar baixa, dividir e cancelar (RF-15, RF-16, RF-36)."""

from collections.abc import Collection, Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.orm import Session

from app.core.auth import Paging
from app.core.dates import add_months
from app.core.errors import AppError, field_error
from app.core.money import ZERO, installments
from app.core.search import contains
from app.modules.audit import service as audit
from app.modules.finance.models import FinanceEntry
from app.modules.finance.schemas import (
    Direction,
    EntriesOut,
    EntryChange,
    EntryIn,
    EntryOut,
    EntryStatus,
    PayIn,
    SplitIn,
    StageRef,
    StatusFilter,
)
from app.modules.identity.service import Actor
from app.modules.projects import service as projects

# quem não pode mudar depois de pago (RN-18) ou quando representa diárias (RN-15)
FIXED = ("amount", "project_id", "stage_id", "category")

OPEN = FinanceEntry.paid_on.is_(None) & FinanceEntry.canceled_at.is_(None)


# leitura


def _allowed(actor: Actor) -> list[ColumnElement[bool]]:
    """O gestor só trata de contas a pagar de obra (REQUIREMENTS §3)."""
    where = [FinanceEntry.organization_id == actor.company]
    if actor.role == "manager":
        where += [FinanceEntry.direction == "payable", FinanceEntry.project_id.is_not(None)]
    return where


def _find(db: Session, actor: Actor, entry_id: UUID, lock: bool = False) -> FinanceEntry:
    query = select(FinanceEntry).where(FinanceEntry.id == entry_id, *_allowed(actor))
    found = db.scalar(query.with_for_update() if lock else query)
    if found is None:
        raise AppError(404, "not_found")
    return found


def status_of(entry: FinanceEntry, today: date) -> EntryStatus:
    if entry.canceled_at:
        return "canceled"
    if entry.paid_on:
        return "paid"
    return "overdue" if entry.due_on < today else "open"  # RN-17


def _outs(db: Session, actor: Actor, entries: Sequence[FinanceEntry]) -> list[EntryOut]:
    company, today = actor.company, actor.today
    works = projects.refs(db, company, {entry.project_id for entry in entries if entry.project_id})
    stages = projects.stage_names(
        db, company, {entry.stage_id for entry in entries if entry.stage_id}
    )
    return [
        EntryOut(
            id=entry.id,
            direction=entry.direction,
            origin=entry.origin,
            project=works[entry.project_id] if entry.project_id else None,
            stage=StageRef(id=entry.stage_id, name=stages[entry.stage_id])
            if entry.stage_id
            else None,
            category=entry.category,
            description=entry.description,
            counterparty=entry.counterparty,
            amount=entry.amount,
            issued_on=entry.issued_on,
            due_on=entry.due_on,
            status=status_of(entry, today),
            paid_on=entry.paid_on,
            payment_method=entry.payment_method,
            installment_no=entry.installment_no,
            installment_count=entry.installment_count,
            cancel_reason=entry.cancel_reason,
        )
        for entry in entries
    ]


def _out(db: Session, actor: Actor, entry: FinanceEntry) -> EntryOut:
    return _outs(db, actor, [entry])[0]


def read(db: Session, actor: Actor, entry_id: UUID) -> EntryOut:
    return _out(db, actor, _find(db, actor, entry_id))


def _with_status(status: StatusFilter | None, today: date) -> list[ColumnElement[bool]]:
    if status == "open":  # o vencido continua em aberto
        return [OPEN]
    if status == "overdue":
        return [OPEN, FinanceEntry.due_on < today]
    if status == "paid":
        return [FinanceEntry.paid_on.is_not(None)]
    if status == "canceled":
        return [FinanceEntry.canceled_at.is_not(None)]
    if status == "not_canceled":
        return [FinanceEntry.canceled_at.is_(None)]
    return []


def entries(
    db: Session,
    actor: Actor,
    direction: Direction | None,
    status: StatusFilter | None,
    project_id: UUID | None,
    stage_id: UUID | None,
    due_from: date | None,
    due_to: date | None,
    search: str,
    pages: Paging,
) -> EntriesOut:
    where = _allowed(actor) + _with_status(status, actor.today)
    if direction:
        where.append(FinanceEntry.direction == direction)
    if project_id:
        where.append(FinanceEntry.project_id == project_id)
    if stage_id:
        where.append(FinanceEntry.stage_id == stage_id)
    if due_from:
        where.append(FinanceEntry.due_on >= due_from)
    if due_to:
        where.append(FinanceEntry.due_on <= due_to)
    if search:
        where.append(
            or_(
                contains(search, FinanceEntry.description, FinanceEntry.counterparty),
                FinanceEntry.project_id.in_(projects.ids_named(actor.company, search)),
            )
        )
    amount: ColumnElement[Decimal] = func.sum(FinanceEntry.amount)
    if status != "canceled":
        amount = func.sum(FinanceEntry.amount).filter(FinanceEntry.canceled_at.is_(None))
    total, total_amount = db.execute(select(func.count(), amount).where(*where)).one()
    first: list[Any] = [FinanceEntry.due_on]
    if status == "paid":  # o que acabou de acontecer vem primeiro
        first = [FinanceEntry.paid_on.desc()]
    elif status == "canceled":
        first = [FinanceEntry.canceled_at.desc()]
    found = db.scalars(
        select(FinanceEntry)
        .where(*where)
        .order_by(*first, FinanceEntry.installment_no, FinanceEntry.created_at, FinanceEntry.id)
        .limit(pages.page_size)
        .offset(pages.offset)
    ).all()
    return EntriesOut(
        items=_outs(db, actor, found),
        total=total,
        page=pages.page,
        page_size=pages.page_size,
        amount_total=total_amount or ZERO,
    )


# lançar


def _check_reach(actor: Actor, direction: Direction, project_id: UUID | None) -> None:
    if actor.role == "manager" and (direction != "payable" or project_id is None):
        raise AppError(403, "forbidden")


def _check_stage(db: Session, actor: Actor, project_id: UUID | None, stage_id: UUID | None) -> None:
    if stage_id is None:
        return
    known = projects.stage_ids(db, actor.company, project_id) if project_id else set()
    if stage_id not in known:
        raise field_error("stage_id", "wrong_stage")


def _add(
    db: Session,
    actor: Actor,
    amount: Decimal,
    count: int,
    first_due_on: date,
    field: str,
    first_id: UUID | None = None,
    **common: Any,
) -> tuple[UUID, list[FinanceEntry]]:
    """Uma conta por mês, somando o total exato (RN-16). Uma só não é parcela."""
    group = uuid4()
    made = [
        FinanceEntry(
            id=(first_id if index == 0 else None) or uuid4(),
            organization_id=actor.company,
            amount=part,
            due_on=add_months(first_due_on, index),
            installment_group=group,
            installment_no=index + 1,
            installment_count=count,
            created_by=actor.user_id,
            **common,
        )
        for index, part in enumerate(installments(amount, count, field))
    ]
    db.add_all(made)
    db.flush()
    return group, made


def create(db: Session, actor: Actor, data: EntryIn) -> list[EntryOut]:
    _check_reach(actor, data.direction, data.project_id)
    client_id = None
    if data.project_id:
        project = projects.for_new_work(db, actor.company, data.project_id)
        client_id = project.client_id if data.direction == "receivable" else None
    _check_stage(db, actor, data.project_id, data.stage_id)
    common = {
        "direction": data.direction,
        "project_id": data.project_id,
        "stage_id": data.stage_id,
        "client_id": client_id,
        "category": data.category,
        "description": data.description,
        "counterparty": data.counterparty or None,
        "issued_on": data.issued_on or actor.today,
    }
    if data.installments > 1:
        _, made = _add(
            db,
            actor,
            data.amount,
            data.installments,
            data.due_on,
            "installments",
            data.id,
            **common,
        )
    else:
        entry = FinanceEntry(
            id=data.id or uuid4(),
            organization_id=actor.company,
            amount=data.amount,
            due_on=data.due_on,
            created_by=actor.user_id,
            **common,
        )
        db.add(entry)
        db.flush()
        made = [entry]
    return _outs(db, actor, made)


# mudar


def _refuse_canceled(entry: FinanceEntry) -> None:
    if entry.canceled_at:
        raise AppError(409, "entry_canceled")


def _refuse_paid(entry: FinanceEntry) -> None:
    if entry.paid_on:
        raise AppError(409, "entry_paid")


def update(db: Session, actor: Actor, entry_id: UUID, data: EntryChange) -> EntryOut:
    entry = _find(db, actor, entry_id, lock=True)
    _refuse_canceled(entry)
    changes = data.model_dump(exclude_unset=True)
    if "project_id" in changes and "stage_id" not in changes:
        if changes["project_id"] != entry.project_id:
            changes["stage_id"] = None  # a etapa era da outra obra
    changes = {
        field: value or None if field == "counterparty" else value
        for field, value in changes.items()
        if value != getattr(entry, field)
    }
    if any(field in FIXED for field in changes):
        _refuse_paid(entry)
        if entry.origin == "closing":
            raise AppError(409, "entry_from_closing")
    project_id = changes.get("project_id", entry.project_id)
    if "project_id" in changes:
        _check_reach(actor, entry.direction, project_id)
        if project_id:
            project = projects.for_new_work(db, actor.company, project_id)
            entry.client_id = project.client_id if entry.direction == "receivable" else None
        else:
            entry.client_id = None
    if "project_id" in changes or "stage_id" in changes:
        _check_stage(db, actor, project_id, changes.get("stage_id", entry.stage_id))
    if changes.get("category") == "contract" and entry.direction == "payable":
        raise field_error("category", "wrong_category")
    for field, value in changes.items():
        setattr(entry, field, value)
    return _saved(db, actor, entry)


def _saved(db: Session, actor: Actor, entry: FinanceEntry) -> EntryOut:
    entry.updated_at = datetime.now(UTC)
    db.flush()
    return _out(db, actor, entry)


def _record(db: Session, actor: Actor, entry: FinanceEntry, action: str) -> None:
    audit.record(
        db,
        actor.company,
        actor.user_id,
        f"entry.{action}",
        "finance_entry",
        entry.id,
        {"amount": str(entry.amount)},
    )


def pay(db: Session, actor: Actor, entry_id: UUID, data: PayIn) -> EntryOut:
    entry = _find(db, actor, entry_id, lock=True)
    _refuse_canceled(entry)
    _refuse_paid(entry)
    if data.paid_on > actor.today:
        raise field_error("paid_on", "future_day")
    entry.paid_on = data.paid_on
    entry.payment_method = data.payment_method
    _record(db, actor, entry, "paid")
    return _saved(db, actor, entry)


def unpay(db: Session, actor: Actor, entry_id: UUID) -> EntryOut:
    entry = _find(db, actor, entry_id, lock=True)
    if entry.paid_on is None:
        raise AppError(409, "entry_not_paid")
    entry.paid_on = None
    entry.payment_method = None
    _record(db, actor, entry, "unpaid")
    return _saved(db, actor, entry)


def cancel(db: Session, actor: Actor, entry_id: UUID, reason: str) -> EntryOut:
    entry = _find(db, actor, entry_id, lock=True)
    _refuse_canceled(entry)
    _refuse_paid(entry)
    entry.canceled_at = datetime.now(UTC)
    entry.cancel_reason = reason
    _record(db, actor, entry, "canceled")
    return _saved(db, actor, entry)


def split(db: Session, actor: Actor, entry_id: UUID, data: SplitIn) -> EntryOut:
    """Pagamento parcial: uma parte vira outro lançamento, com o mesmo destino (RN-15)."""
    entry = _find(db, actor, entry_id, lock=True)
    if db.get(FinanceEntry, data.new_id):  # o mesmo envio de novo
        raise AppError(409, "already_exists")
    _refuse_canceled(entry)
    _refuse_paid(entry)
    if entry.origin == "closing":
        raise AppError(409, "entry_from_closing")
    if data.amount >= entry.amount:
        raise field_error("amount", "split_too_large")
    part = FinanceEntry(
        id=data.new_id,
        amount=data.amount,
        due_on=data.due_on,
        created_by=actor.user_id,
        **{
            field: getattr(entry, field)
            for field in (
                "organization_id",
                "direction",
                "origin",
                "project_id",
                "stage_id",
                "client_id",
                "category",
                "description",
                "counterparty",
                "issued_on",
                "installment_group",
                "installment_no",
                "installment_count",
            )
        },
    )
    db.add(part)
    entry.amount -= data.amount
    entry.updated_at = datetime.now(UTC)
    _record(db, actor, entry, "split")
    db.flush()
    return _out(db, actor, part)


# o que os outros módulos pedem


def has_active(db: Session, company: UUID, group: UUID) -> bool:
    """Há parcela deste grupo que não foi cancelada (RN-40)."""
    found = db.scalar(
        select(FinanceEntry.id)
        .where(
            FinanceEntry.organization_id == company,
            FinanceEntry.installment_group == group,
            FinanceEntry.canceled_at.is_(None),
        )
        .limit(1)
    )
    return found is not None


def canceled(db: Session, company: UUID, ids: Collection[UUID]) -> set[UUID]:
    """Destas contas, as canceladas: as diárias delas voltam a ficar abertas (RN-21)."""
    return set(
        db.scalars(
            select(FinanceEntry.id).where(
                FinanceEntry.organization_id == company,
                FinanceEntry.id.in_(ids),
                FinanceEntry.canceled_at.is_not(None),
            )
        )
    )


@dataclass(frozen=True)
class ClosingBill:
    """O que se deve a um profissional por uma etapa de uma obra."""

    project_id: UUID
    stage_id: UUID | None
    description: str
    counterparty: str
    amount: Decimal


def add_closing(
    db: Session, actor: Actor, bills: Iterable[ClosingBill], due_on: date
) -> list[UUID]:
    """As contas de um fechamento de diárias. Vale mesmo em obra já encerrada (RN-13)."""
    made = [
        FinanceEntry(
            id=uuid4(),
            organization_id=actor.company,
            direction="payable",
            origin="closing",
            project_id=bill.project_id,
            stage_id=bill.stage_id,
            category="labor",
            description=bill.description,
            counterparty=bill.counterparty,
            amount=bill.amount,
            issued_on=actor.today,
            due_on=due_on,
            created_by=actor.user_id,
        )
        for bill in bills
    ]
    db.add_all(made)
    db.flush()
    return [entry.id for entry in made]


def add_receivables(
    db: Session,
    actor: Actor,
    project_id: UUID,
    description: str,
    client_name: str,
    amount: Decimal,
    count: int,
    first_due_on: date,
) -> tuple[UUID, list[FinanceEntry]]:
    """As parcelas de um orçamento aceito (RF-36). Só em obra que ainda recebe contas."""
    project = projects.for_new_work(db, actor.company, project_id)
    return _add(
        db,
        actor,
        amount,
        count,
        first_due_on,
        "count",
        direction="receivable",
        project_id=project.id,
        client_id=project.client_id,
        category="contract",
        description=description,
        counterparty=client_name,
        issued_on=actor.today,
    )
