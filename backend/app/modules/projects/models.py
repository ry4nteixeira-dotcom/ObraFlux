"""Obras (docs/DATABASE.md, seções 6 e 7)."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.modules.projects.schemas import ProjectStatus, RequestStatus

Instant = DateTime(timezone=True)


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    number: Mapped[int]
    client_id: Mapped[UUID]
    name: Mapped[str]
    address: Mapped[str | None]
    status: Mapped[ProjectStatus] = mapped_column(String, default="planned")
    base_contract_amount: Mapped[Decimal] = mapped_column(default=Decimal("0.00"))
    starts_on: Mapped[date | None]
    due_on: Mapped[date | None]
    completed_on: Mapped[date | None]
    updated_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())


class ProjectStage(Base):
    __tablename__ = "project_stages"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    project_id: Mapped[UUID]
    budget_stage_id: Mapped[UUID | None]
    position: Mapped[int]
    name: Mapped[str]
    planned_cost: Mapped[Decimal] = mapped_column(default=Decimal("0.00"))
    progress: Mapped[int] = mapped_column(default=0)
    progress_updated_at: Mapped[datetime | None] = mapped_column(Instant)
    starts_on: Mapped[date | None]
    due_on: Mapped[date | None]
    updated_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())


class ProjectMember(Base):
    __tablename__ = "project_members"

    organization_id: Mapped[UUID]
    project_id: Mapped[UUID] = mapped_column(primary_key=True)
    membership_id: Mapped[UUID] = mapped_column(primary_key=True)


class ChangeRequest(Base):
    __tablename__ = "change_requests"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    project_id: Mapped[UUID]
    description: Mapped[str]
    requested_on: Mapped[date]
    status: Mapped[RequestStatus] = mapped_column(String, default="open")
    created_by: Mapped[UUID]
    created_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())
