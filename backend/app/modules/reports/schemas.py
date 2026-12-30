"""Leituras que cruzam módulos (contracts/http-api.md)."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.core.schemas import MoneyOut

Group = Literal["week", "month"]


class OpeningOut(BaseModel):
    balance: MoneyOut
    date: date


class PeriodOut(BaseModel):
    start: date
    realized_in: MoneyOut
    realized_out: MoneyOut
    expected_in: MoneyOut
    expected_out: MoneyOut
    balance: MoneyOut | None  # só até hoje (RN-37)
    projected_balance: MoneyOut | None  # de hoje em diante (RN-42)


class OverdueOut(BaseModel):
    model_config = ConfigDict(serialize_by_alias=True)

    income: MoneyOut = Field(serialization_alias="in")
    out: MoneyOut


class CashFlowOut(BaseModel):
    opening: OpeningOut | None
    today_balance: MoneyOut | None
    periods: list[PeriodOut]
    overdue: OverdueOut
    canceled_projects_in: MoneyOut
    unclosed_work_logs: MoneyOut


# resultado da obra (RF-20)

# passou do previsto, ou o custo está mais de 10 pontos na frente do progresso (RN-26)
Attention = Literal["over_planned", "cost_ahead"]


class StageResultOut(BaseModel):
    id: UUID
    planned_cost: MoneyOut
    committed: MoneyOut
    progress: int
    progress_updated_at: datetime | None
    attention: list[Attention]
    overdue: bool


class ManagerResultOut(BaseModel):
    """O gestor não vê o que vem de contas a receber (REQUIREMENTS §3)."""

    contracted: MoneyOut
    planned_cost: MoneyOut
    committed: MoneyOut
    paid: MoneyOut
    open_work_logs: MoneyOut
    planned_margin: MoneyOut | None
    projected_margin: MoneyOut | None
    stages: list[StageResultOut]
    unstaged_cost: MoneyOut
    progress_updated_at: datetime | None


class ResultOut(ManagerResultOut):
    received: MoneyOut
    realized_profit: MoneyOut
    # contas a receber de contrato − contratado: positivo é parcelado a mais (RN-45)
    contract_receivables_gap: MoneyOut


# painel (RF-21)


# encerradas não aparecem no painel (RN-44)
RunningStatus = Literal["planned", "active", "paused"]


class ReasonOut(BaseModel):
    kind: Literal["over_planned", "cost_ahead", "late"]
    stage: str | None = None
    amount: MoneyOut | None = None
    points: int | None = None
    days: int | None = None


class WorkOut(BaseModel):
    id: UUID
    name: str
    client_name: str
    status: RunningStatus
    due_on: date | None
    progress: MoneyOut | None
    progress_updated_at: datetime | None
    contracted: MoneyOut
    planned_cost: MoneyOut
    committed: MoneyOut
    planned_margin: MoneyOut | None
    projected_margin: MoneyOut | None
    reasons: list[ReasonOut]


class OverdueItemOut(BaseModel):
    id: UUID
    description: str
    counterparty: str | None
    project_name: str | None
    due_on: date
    amount: MoneyOut


class OverdueListOut(BaseModel):
    """Quantas são e quanto somam; em `items`, só as mais antigas."""

    count: int
    total: MoneyOut
    items: list[OverdueItemOut]


class OverdueBillsOut(BaseModel):
    payable: OverdueListOut
    receivable: OverdueListOut | None


class NextDaysOut(BaseModel):
    until: date
    today_balance: MoneyOut | None
    incoming: MoneyOut
    outgoing: MoneyOut
    projected_balance: MoneyOut | None
    overdue_in: MoneyOut
    canceled_projects_in: MoneyOut
    open_work_logs: MoneyOut


class DashboardOut(BaseModel):
    works: list[WorkOut]
    overdue: OverdueBillsOut
    cash: NextDaysOut | None
