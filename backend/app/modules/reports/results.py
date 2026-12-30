"""Quanto cada obra custa, quanto sobra e quem precisa de atenção (RF-20, RF-21)."""

from collections import defaultdict
from collections.abc import Sequence
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import NamedTuple
from uuid import UUID

from sqlalchemy import Select, and_, func, select, union_all
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.money import HUNDRED, ZERO, cents, margin_of
from app.modules.clients.models import Client
from app.modules.finance.models import FinanceEntry
from app.modules.identity.models import Organization
from app.modules.projects.models import Project, ProjectStage
from app.modules.reports.cash import INCOME, LOST, OF_PROJECT, OPEN, SIGNED, total_of
from app.modules.reports.schemas import (
    Attention,
    DashboardOut,
    ManagerResultOut,
    NextDaysOut,
    OverdueBillsOut,
    OverdueItemOut,
    OverdueListOut,
    ReasonOut,
    ResultOut,
    StageResultOut,
    WorkOut,
)
from app.modules.reports.service import approved_totals, contracted, is_open_log
from app.modules.workforce.models import WorkLog

RUNNING = ("planned", "active", "paused")
GAP_LIMIT = 10  # pontos entre o custo e o progresso (RN-26); a calibrar nos pilotos
NEXT_DAYS = 30
SHOWN = 5  # vencidas de cada lado; o resto está no financeiro

type Spent = dict[UUID, dict[UUID | None, Decimal]]
# uma obra só, ou a consulta que escolhe quais: o banco cruza sem receber a lista de volta
type Projects = Sequence[UUID] | Select[UUID]


class Stage(NamedTuple):
    id: UUID
    name: str
    planned_cost: Decimal
    progress: int
    progress_updated_at: datetime | None
    due_on: date | None


def _spent(db: Session, company: UUID, projects: Projects) -> Spent:
    """Comprometido por obra e etapa: contas não canceladas e diárias ainda abertas (RN-23)."""
    bills = select(
        FinanceEntry.project_id.label("project"),
        FinanceEntry.stage_id.label("stage"),
        FinanceEntry.amount.label("amount"),
    ).where(
        FinanceEntry.organization_id == company,
        FinanceEntry.project_id.in_(projects),
        ~INCOME,
        FinanceEntry.canceled_at.is_(None),
    )
    logs = select(WorkLog.project_id, WorkLog.stage_id, WorkLog.amount).where(
        WorkLog.organization_id == company,
        WorkLog.project_id.in_(projects),
        is_open_log(company),
    )
    both = union_all(bills, logs).subquery()
    found: Spent = defaultdict(dict)
    for row in db.execute(
        select(both.c.project, both.c.stage, func.sum(both.c.amount).label("amount")).group_by(
            both.c.project, both.c.stage
        )
    ):
        found[row.project][row.stage] = row.amount
    return found


def _stages(db: Session, company: UUID, projects: Projects) -> dict[UUID, list[Stage]]:
    found: dict[UUID, list[Stage]] = defaultdict(list)
    for project, *stage in db.execute(
        select(ProjectStage.project_id, *(getattr(ProjectStage, name) for name in Stage._fields))
        .where(ProjectStage.organization_id == company, ProjectStage.project_id.in_(projects))
        .order_by(ProjectStage.project_id, ProjectStage.position)
    ):
        found[project].append(Stage(*stage))
    return found


def attention(planned: Decimal, committed: Decimal, progress: int) -> list[Attention]:
    """RN-26. Passar do previsto já diz tudo: a distância do progresso não se repete."""
    if committed > planned:
        return ["over_planned"]
    # comprometido ÷ previsto − progresso > 10 pontos, sem dividir nem arredondar
    if planned > 0 and committed * HUNDRED > (progress + GAP_LIMIT) * planned:
        return ["cost_ahead"]
    return []


def _points(planned: Decimal, committed: Decimal, progress: int) -> int:
    ahead = committed * HUNDRED / planned - progress
    return int(ahead.quantize(Decimal(1), ROUND_HALF_UP))


def _progress(stages: list[Stage]) -> Decimal | None:
    """RN-12, a mesma conta de `projects`."""
    if not stages:
        return None
    planned = sum((stage.planned_cost for stage in stages), ZERO)
    if planned == 0:
        return cents(Decimal(sum(stage.progress for stage in stages)) / len(stages))
    return cents(sum((stage.progress * stage.planned_cost for stage in stages), ZERO) / planned)


# resultado


def result(
    db: Session, company: UUID, role: str | None, today: date, project_id: UUID
) -> ResultOut | ManagerResultOut:
    found = db.scalar(
        select(Project.id).where(Project.id == project_id, Project.organization_id == company)
    )
    if found is None:
        raise AppError(404, "not_found")
    contract = contracted(db, company, [project_id])[project_id]
    stages = _stages(db, company, [project_id])[project_id]
    spent = _spent(db, company, [project_id])[project_id]
    mine = and_(FinanceEntry.organization_id == company, FinanceEntry.project_id == project_id)
    moved = db.execute(
        select(
            total_of(FinanceEntry.amount, ~INCOME, FinanceEntry.paid_on.is_not(None)).label("paid"),
            total_of(FinanceEntry.amount, INCOME, FinanceEntry.paid_on.is_not(None)).label(
                "received"
            ),
            total_of(FinanceEntry.amount, FinanceEntry.category == "contract").label("charged"),
        ).where(mine, FinanceEntry.canceled_at.is_(None))
    ).one()
    logs = db.scalar(
        select(func.sum(WorkLog.amount)).where(
            WorkLog.organization_id == company,
            WorkLog.project_id == project_id,
            is_open_log(company),
        )
    )
    planned = sum((stage.planned_cost for stage in stages), ZERO)
    committed = sum(spent.values(), ZERO)
    measured = [stage.progress_updated_at for stage in stages if stage.progress_updated_at]
    shown = {
        "contracted": contract,
        "planned_cost": planned,
        "committed": committed,
        "paid": moved.paid,
        "open_work_logs": logs or ZERO,
        "planned_margin": margin_of(contract, planned),
        "projected_margin": margin_of(contract, max(planned, committed)),  # RN-25
        "stages": [
            StageResultOut(
                id=stage.id,
                planned_cost=stage.planned_cost,
                committed=spent.get(stage.id, ZERO),
                progress=stage.progress,
                progress_updated_at=stage.progress_updated_at,
                attention=attention(stage.planned_cost, spent.get(stage.id, ZERO), stage.progress),
                overdue=stage.progress < 100 and stage.due_on is not None and stage.due_on < today,
            )
            for stage in stages
        ],
        "unstaged_cost": spent.get(None, ZERO),  # RN-27
        "progress_updated_at": max(measured, default=None),
    }
    if role == "manager":  # o que vem de contas a receber não é dele
        return ManagerResultOut(**shown)
    return ResultOut(
        **shown,
        received=moved.received,
        realized_profit=moved.received - moved.paid,  # RN-33
        contract_receivables_gap=moved.charged - contract,  # RN-45
    )


# painel


def _reasons(
    stages: list[Stage], spent: dict[UUID | None, Decimal], due_on: date | None, today: date
) -> list[ReasonOut]:
    found = []
    for stage in stages:
        cost = spent.get(stage.id, ZERO)
        for kind in attention(stage.planned_cost, cost, stage.progress):
            over = kind == "over_planned"
            found.append(
                ReasonOut(
                    kind=kind,
                    stage=stage.name,
                    amount=cost - stage.planned_cost if over else None,
                    points=None if over else _points(stage.planned_cost, cost, stage.progress),
                )
            )
    if due_on and due_on < today:
        found.append(ReasonOut(kind="late", days=(today - due_on).days))
    return found


def _works(db: Session, company: UUID, today: date) -> list[WorkOut]:
    running = and_(Project.organization_id == company, Project.status.in_(RUNNING))
    approved = approved_totals(company).subquery()
    rows = db.execute(
        select(
            Project.id,
            Project.name,
            Client.name.label("client_name"),
            Project.status,
            Project.due_on,
            (Project.base_contract_amount + func.coalesce(approved.c.total, ZERO)).label(
                "contract"
            ),
        )
        .join(Client, and_(Client.organization_id == company, Client.id == Project.client_id))
        .outerjoin(approved, approved.c.project_id == Project.id)
        .where(running)
    ).all()
    these = select(Project.id).where(running)
    stages, spent = _stages(db, company, these), _spent(db, company, these)
    works = []
    for row in rows:
        own, costs = stages[row.id], spent[row.id]
        planned = sum((stage.planned_cost for stage in own), ZERO)
        committed = sum(costs.values(), ZERO)
        measured = [stage.progress_updated_at for stage in own if stage.progress_updated_at]
        works.append(
            WorkOut(
                id=row.id,
                name=row.name,
                client_name=row.client_name,
                status=row.status,
                due_on=row.due_on,
                progress=_progress(own),
                progress_updated_at=max(measured, default=None),
                contracted=row.contract,
                planned_cost=planned,
                committed=committed,
                planned_margin=margin_of(row.contract, planned),
                projected_margin=margin_of(row.contract, max(planned, committed)),
                reasons=_reasons(own, costs, row.due_on, today),
            )
        )
    # RN-44: quem precisa de atenção, da menor margem para a maior; sem contrato, por último
    works.sort(
        key=lambda work: (
            not work.reasons,
            work.projected_margin is None,
            work.projected_margin or ZERO,
            work.name.casefold(),
        )
    )
    return works


def _overdue(db: Session, company: UUID, today: date, admin: bool) -> OverdueBillsOut:
    where = [FinanceEntry.organization_id == company, OPEN, FinanceEntry.due_on < today]
    if not admin:  # o gestor só vê contas a pagar de obra (RN-44)
        where += [~INCOME, FinanceEntry.project_id.is_not(None)]
    side = FinanceEntry.direction
    late = (
        select(
            FinanceEntry.id,
            side,
            FinanceEntry.description,
            FinanceEntry.counterparty,
            FinanceEntry.due_on,
            FinanceEntry.amount,
            Project.name.label("project_name"),
            func.count().over(partition_by=side).label("many"),
            func.sum(FinanceEntry.amount).over(partition_by=side).label("total"),
            func.row_number()
            .over(partition_by=side, order_by=(FinanceEntry.due_on, FinanceEntry.id))
            .label("place"),
        )
        .outerjoin(Project, OF_PROJECT)
        .where(*where)
        .subquery()
    )
    groups = {
        name: OverdueListOut(count=0, total=ZERO, items=[]) for name in ("payable", "receivable")
    }
    for row in db.execute(select(late).where(late.c.place <= SHOWN).order_by(late.c.place)):
        group = groups[row.direction]
        group.count, group.total = row.many, row.total
        group.items.append(
            OverdueItemOut(
                id=row.id,
                description=row.description,
                counterparty=row.counterparty,
                project_name=row.project_name,
                due_on=row.due_on,
                amount=row.amount,
            )
        )
    return OverdueBillsOut(
        payable=groups["payable"], receivable=groups["receivable"] if admin else None
    )


def _next_days(db: Session, company: UUID, today: date) -> NextDaysOut:
    """O caixa dos próximos 30 dias, com as mesmas regras do fluxo (RN-42)."""
    until = today + timedelta(days=NEXT_DAYS)
    waiting = (
        select(func.coalesce(func.sum(WorkLog.amount), ZERO))
        .where(WorkLog.organization_id == company, is_open_log(company))
        .scalar_subquery()
    )
    company_row = db.execute(
        select(Organization.cash_opening_balance, waiting.label("logs")).where(
            Organization.id == company
        )
    ).one()
    soon = FinanceEntry.due_on <= until
    moved = db.execute(
        select(
            total_of(
                SIGNED,
                FinanceEntry.paid_on.is_not(None),
                FinanceEntry.paid_on >= Organization.cash_opening_date,
            ).label("since"),
            total_of(
                FinanceEntry.amount, OPEN, INCOME, ~LOST, soon, FinanceEntry.due_on >= today
            ).label("incoming"),
            total_of(FinanceEntry.amount, OPEN, ~INCOME, soon).label("outgoing"),
            total_of(FinanceEntry.amount, OPEN, INCOME, ~LOST, FinanceEntry.due_on < today).label(
                "late"
            ),
            total_of(FinanceEntry.amount, OPEN, LOST).label("lost"),
        )
        .join(Organization, Organization.id == FinanceEntry.organization_id)
        .outerjoin(Project, OF_PROJECT)
        .where(FinanceEntry.organization_id == company)
    ).one()
    opening = company_row.cash_opening_balance
    balance = None if opening is None else opening + moved.since
    return NextDaysOut(
        until=until,
        today_balance=balance,
        incoming=moved.incoming,
        outgoing=moved.outgoing,
        projected_balance=None if balance is None else balance + moved.incoming - moved.outgoing,
        overdue_in=moved.late,
        canceled_projects_in=moved.lost,
        open_work_logs=company_row.logs,
    )


def dashboard(db: Session, company: UUID, role: str | None, today: date) -> DashboardOut:
    admin = role != "manager"
    return DashboardOut(
        works=_works(db, company, today),
        overdue=_overdue(db, company, today, admin),
        cash=_next_days(db, company, today) if admin else None,
    )
