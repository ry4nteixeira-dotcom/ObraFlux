"""Contas a pagar e a receber (docs/DATABASE.md, seção 8)."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.modules.finance.schemas import Category, Direction, Origin, PaymentMethod

Instant = DateTime(timezone=True)


class FinanceEntry(Base):
    __tablename__ = "finance_entries"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    direction: Mapped[Direction] = mapped_column(String)
    origin: Mapped[Origin] = mapped_column(String, default="manual")
    project_id: Mapped[UUID | None]
    stage_id: Mapped[UUID | None]
    client_id: Mapped[UUID | None]
    category: Mapped[Category] = mapped_column(String)
    description: Mapped[str]
    counterparty: Mapped[str | None]
    amount: Mapped[Decimal]
    issued_on: Mapped[date]
    due_on: Mapped[date]
    paid_on: Mapped[date | None]  # quitação por inteiro (RN-15)
    payment_method: Mapped[PaymentMethod | None] = mapped_column(String)
    installment_group: Mapped[UUID | None]
    installment_no: Mapped[int | None]
    installment_count: Mapped[int | None]
    canceled_at: Mapped[datetime | None] = mapped_column(Instant)
    cancel_reason: Mapped[str | None]
    created_by: Mapped[UUID]
    created_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())
