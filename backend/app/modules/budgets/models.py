"""Orçamentos (docs/DATABASE.md, seção 7). Cada revisão é uma linha."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import DateTime, LargeBinary, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.modules.budgets.schemas import Category, DecidedVia, Status

Instant = DateTime(timezone=True)


class Budget(Base):
    __tablename__ = "budgets"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    number: Mapped[int]
    revision: Mapped[int] = mapped_column(default=1)
    client_id: Mapped[UUID]
    project_id: Mapped[UUID | None]
    is_addendum: Mapped[bool] = mapped_column(default=False)
    is_deduction: Mapped[bool] = mapped_column(default=False)  # supressão (RN-45)
    change_request_id: Mapped[UUID | None]
    installment_group: Mapped[UUID | None]  # as parcelas já geradas (RN-40)
    title: Mapped[str]
    status: Mapped[Status] = mapped_column(String, default="draft")
    markup_percent: Mapped[Decimal] = mapped_column(default=Decimal("0.00"))
    discount_amount: Mapped[Decimal] = mapped_column(default=Decimal("0.00"))
    cost_total: Mapped[Decimal] = mapped_column(default=Decimal("0.00"))
    price_total: Mapped[Decimal] = mapped_column(default=Decimal("0.00"))
    valid_until: Mapped[date | None]
    terms: Mapped[str | None]
    share_nonce: Mapped[bytes | None] = mapped_column(LargeBinary)
    share_token_hash: Mapped[bytes | None] = mapped_column(LargeBinary)
    sent_at: Mapped[datetime | None] = mapped_column(Instant)
    sent_by: Mapped[UUID | None]
    email_sent_at: Mapped[datetime | None] = mapped_column(Instant)
    decision_notified_at: Mapped[datetime | None] = mapped_column(Instant)
    decided_at: Mapped[datetime | None] = mapped_column(Instant)
    decided_by_name: Mapped[str | None]
    decided_via: Mapped[DecidedVia | None] = mapped_column(String)
    decision_note: Mapped[str | None]
    lock_version: Mapped[int] = mapped_column(default=1)
    created_by: Mapped[UUID]
    updated_by: Mapped[UUID]
    updated_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())


class BudgetStage(Base):
    __tablename__ = "budget_stages"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    budget_id: Mapped[UUID]
    position: Mapped[int]
    name: Mapped[str]
    target_stage_id: Mapped[UUID | None]  # a etapa da obra que a supressão encolhe


class BudgetItem(Base):
    __tablename__ = "budget_items"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    stage_id: Mapped[UUID]
    position: Mapped[int]
    category: Mapped[Category] = mapped_column(String)
    description: Mapped[str]
    unit: Mapped[str]
    quantity: Mapped[Decimal]
    unit_cost: Mapped[Decimal]
    line_cost: Mapped[Decimal]
    line_price: Mapped[Decimal]
