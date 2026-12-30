"""Profissionais, equipe e diárias (docs/DATABASE.md, seção 8)."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import DateTime, FetchedValue, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

Instant = DateTime(timezone=True)


class Worker(Base):
    """Quem trabalha nas obras. Não precisa ter conta no sistema."""

    __tablename__ = "workers"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    name: Mapped[str]
    trade: Mapped[str | None]
    phone: Mapped[str | None]
    daily_rate: Mapped[Decimal]
    archived_at: Mapped[datetime | None] = mapped_column(Instant)
    updated_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())


class ProjectWorker(Base):
    __tablename__ = "project_workers"

    organization_id: Mapped[UUID]
    project_id: Mapped[UUID] = mapped_column(primary_key=True)
    worker_id: Mapped[UUID] = mapped_column(primary_key=True)
    role_note: Mapped[str | None]
    starts_on: Mapped[date | None]
    ends_on: Mapped[date | None]


class WorkLog(Base):
    __tablename__ = "work_logs"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    worker_id: Mapped[UUID]
    project_id: Mapped[UUID]
    stage_id: Mapped[UUID | None]
    work_date: Mapped[date]
    day_fraction: Mapped[Decimal]
    rate_snapshot: Mapped[Decimal]  # a diária do dia do registro (RN-20)
    amount: Mapped[Decimal] = mapped_column(server_default=FetchedValue())  # o banco calcula
    finance_entry_id: Mapped[UUID | None]  # o fechamento; cancelado, a diária volta a abrir
    created_by: Mapped[UUID]
