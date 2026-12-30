"""Leituras que cruzam módulos (docs/ARCHITECTURE.md, seção 5). Aqui nada é alterado."""

from collections.abc import Collection
from decimal import Decimal
from uuid import UUID

from sqlalchemy import ColumnElement, Select, and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.core.money import ZERO
from app.modules.budgets.models import Budget, BudgetStage
from app.modules.finance.models import FinanceEntry
from app.modules.projects.models import Project
from app.modules.workforce.models import WorkLog


def approved_totals(company: UUID) -> Select[UUID | None, Decimal]:
    """Por obra: orçamentos aprovados − supressões aprovadas (RN-10)."""
    signed = case((Budget.is_deduction, -Budget.price_total), else_=Budget.price_total)
    return (
        select(Budget.project_id, func.sum(signed).label("total"))
        .where(
            Budget.organization_id == company,
            Budget.status == "approved",
            Budget.project_id.is_not(None),
        )
        .group_by(Budget.project_id)
    )


def contracted(db: Session, company: UUID, projects: Collection[UUID]) -> dict[UUID, Decimal]:
    """Valor-base mais o que foi aprovado (RN-10)."""
    approved = approved_totals(company).where(Budget.project_id.in_(projects)).subquery()
    rows = db.execute(
        select(Project.id, Project.base_contract_amount + func.coalesce(approved.c.total, ZERO))
        .outerjoin(approved, approved.c.project_id == Project.id)
        .where(Project.organization_id == company, Project.id.in_(projects))
    )
    return {project: amount for project, amount in rows}


def _canceled_closing(company: UUID) -> ColumnElement[bool]:
    return WorkLog.finance_entry_id.in_(
        select(FinanceEntry.id).where(
            FinanceEntry.organization_id == company, FinanceEntry.canceled_at.is_not(None)
        )
    )


def is_closed_log(company: UUID) -> ColumnElement[bool]:
    """Diária que já é conta a pagar valendo (RN-21)."""
    return and_(WorkLog.finance_entry_id.is_not(None), ~_canceled_closing(company))


def is_open_log(company: UUID) -> ColumnElement[bool]:
    """Diária que ainda vira conta a pagar. Sem valor, não há o que fechar."""
    return and_(
        WorkLog.amount > 0,
        or_(WorkLog.finance_entry_id.is_(None), _canceled_closing(company)),
    )


def has_open_logs(db: Session, company: UUID, project_id: UUID) -> bool:
    found = db.scalar(
        select(WorkLog.id)
        .where(
            WorkLog.organization_id == company,
            WorkLog.project_id == project_id,
            is_open_log(company),
        )
        .limit(1)
    )
    return found is not None


def stages_in_use(db: Session, company: UUID, stages: Collection[UUID]) -> set[UUID]:
    """Etapas com lançamento, mesmo cancelado, com diária ou apontadas por supressão (RN-14)."""
    pointed = db.scalars(
        select(BudgetStage.target_stage_id)
        .where(BudgetStage.organization_id == company, BudgetStage.target_stage_id.in_(stages))
        .union(
            select(FinanceEntry.stage_id).where(
                FinanceEntry.organization_id == company, FinanceEntry.stage_id.in_(stages)
            ),
            select(WorkLog.stage_id).where(
                WorkLog.organization_id == company, WorkLog.stage_id.in_(stages)
            ),
        )
    )
    return {stage for stage in pointed if stage}
