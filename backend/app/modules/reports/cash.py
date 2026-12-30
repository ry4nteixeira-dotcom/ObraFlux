"""Fluxo de caixa (RF-27): o que já se moveu, o que falta e quanto sobra."""

from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import ColumnElement, Date, DateTime, and_, case, cast, func, select
from sqlalchemy.orm import InstrumentedAttribute, Session

from app.core.dates import first_of, next_of
from app.core.errors import field_error
from app.core.money import ZERO
from app.modules.finance.models import FinanceEntry
from app.modules.identity.models import Organization
from app.modules.projects.models import Project
from app.modules.reports.schemas import CashFlowOut, Group, OpeningOut, OverdueOut, PeriodOut
from app.modules.reports.service import is_open_log
from app.modules.workforce.models import WorkLog

MAX_PERIODS = 60

OPEN = and_(FinanceEntry.paid_on.is_(None), FinanceEntry.canceled_at.is_(None))
INCOME = FinanceEntry.direction == "receivable"
SIGNED = case((INCOME, FinanceEntry.amount), else_=-FinanceEntry.amount)
# receber de obra cancelada é incerto: aparece à parte (RN-42)
LOST = and_(INCOME, func.coalesce(Project.status, "") == "canceled")
OF_PROJECT = and_(
    Project.organization_id == FinanceEntry.organization_id, Project.id == FinanceEntry.project_id
)


def total_of(
    value: ColumnElement[Decimal] | InstrumentedAttribute[Decimal], *where: ColumnElement[bool]
) -> ColumnElement[Decimal]:
    total = func.sum(value)
    return func.coalesce(total.filter(*where) if where else total, ZERO)


def _start(group: Group, day: InstrumentedAttribute[date | None]) -> ColumnElement[date]:
    return cast(func.date_trunc(group, cast(day, DateTime)), Date)


def periods(group: Group, first: date, last: date) -> list[date]:
    """O começo de cada período inteiro que toca o intervalo."""
    if last < first:
        raise field_error("to", "to_before_from")
    starts = [first_of(group, first)]
    while next_of(group, starts[-1]) <= last:
        starts.append(next_of(group, starts[-1]))
        if len(starts) > MAX_PERIODS:
            raise field_error("to", "range_too_long")
    return starts


def cash_flow(
    db: Session, company: UUID, today: date, first: date, last: date, group: Group
) -> CashFlowOut:
    starts = periods(group, first, last)
    end = next_of(group, starts[-1])  # exclusivo
    mine = FinanceEntry.organization_id == company
    opening = db.execute(
        select(Organization.cash_opening_balance, Organization.cash_opening_date).where(
            Organization.id == company
        )
    ).one()
    since = opening.cash_opening_date
    counts = FinanceEntry.paid_on >= since if since else FinanceEntry.paid_on.is_(None)

    # antes do intervalo e até hoje, o que conta para o saldo (RN-37)
    before, ever = db.execute(
        select(total_of(SIGNED, FinanceEntry.paid_on < starts[0]), total_of(SIGNED)).where(
            mine, FinanceEntry.paid_on.is_not(None), counts
        )
    ).one()
    start = _start(group, FinanceEntry.paid_on)
    realized = {
        row.start: row
        for row in db.execute(
            select(
                start.label("start"),
                total_of(FinanceEntry.amount, INCOME).label("income"),
                total_of(FinanceEntry.amount, ~INCOME).label("out"),
                total_of(SIGNED, counts).label("counted"),
            )
            .where(mine, FinanceEntry.paid_on >= starts[0], FinanceEntry.paid_on < end)
            .group_by(start)
        )
    }
    # de hoje até o fim, mesmo que o intervalo comece depois: o previsto acumula
    start = _start(group, FinanceEntry.due_on)
    expected = db.execute(
        select(
            start.label("start"),
            total_of(FinanceEntry.amount, INCOME).label("income"),
            total_of(FinanceEntry.amount, ~INCOME).label("out"),
        )
        .outerjoin(Project, OF_PROJECT)
        .where(mine, OPEN, ~LOST, FinanceEntry.due_on >= today, FinanceEntry.due_on < end)
        .group_by(start)
    ).all()
    due = {row.start: row for row in expected}
    late = db.execute(
        select(
            total_of(FinanceEntry.amount, INCOME, ~LOST, FinanceEntry.due_on < today).label(
                "income"
            ),
            total_of(FinanceEntry.amount, ~INCOME, FinanceEntry.due_on < today).label("out"),
            total_of(FinanceEntry.amount, LOST).label("lost"),
        )
        .outerjoin(Project, OF_PROJECT)
        .where(mine, OPEN)
    ).one()

    waiting = db.scalar(
        select(func.sum(WorkLog.amount)).where(
            WorkLog.organization_id == company, is_open_log(company)
        )
    )

    balance = None if since is None else opening.cash_opening_balance + before
    today_balance = None if since is None else opening.cash_opening_balance + ever
    projected = None if today_balance is None else today_balance - late.out
    if projected is not None:
        projected += sum((r.income - r.out for r in expected if r.start < starts[0]), ZERO)
    found = []
    for begin in starts:
        until = next_of(group, begin)
        done, wait = realized.get(begin), due.get(begin)
        if balance is not None and done:
            balance += done.counted
        if projected is not None and wait:
            projected += wait.income - wait.out
        known = since is not None and until > since and begin <= today
        found.append(
            PeriodOut(
                start=begin,
                realized_in=done.income if done else ZERO,
                realized_out=done.out if done else ZERO,
                expected_in=wait.income if wait else ZERO,
                expected_out=wait.out if wait else ZERO,
                balance=balance if known else None,
                projected_balance=projected if until > today else None,
            )
        )
    return CashFlowOut(
        opening=OpeningOut(balance=opening.cash_opening_balance, date=since) if since else None,
        today_balance=today_balance,
        periods=found,
        overdue=OverdueOut(income=late.income, out=late.out),
        canceled_projects_in=late.lost,
        unclosed_work_logs=waiting or ZERO,
    )
