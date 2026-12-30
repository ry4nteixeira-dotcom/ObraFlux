"""Entradas e saídas de orçamento. Totais só saem: nenhuma entrada tem lugar para eles."""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

from app.core.schemas import (
    Day,
    IdIn,
    InputModel,
    Markup,
    Money,
    MoneyOut,
    Name,
    Page,
    Quantity,
    QuantityOut,
)
from app.modules.clients.schemas import ClientRef
from app.modules.identity.schemas import Token
from app.modules.projects.schemas import ProjectRef

MAX_STAGES = 50
MAX_ITEMS = 500

Status = Literal["draft", "sent", "approved", "rejected", "superseded"]
# enviado com a validade vencida é uma situação derivada (RN-06)
StatusFilter = Literal["draft", "sent", "expired", "approved", "rejected"]
DecidedVia = Literal["public_link", "internal"]
Kind = Literal["contract", "addition", "suppression"]
Category = Literal["material", "labor", "equipment", "subcontract", "other"]

# o rascunho pode ser salvo pela metade: o que falta só é cobrado ao enviar (RN-05)
Label = Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
Unit = Annotated[str, StringConstraints(strip_whitespace=True, max_length=10)]


class NewBudgetIn(IdIn):
    client_id: UUID
    title: Name
    valid_until: Day | None = None


class DuplicateIn(IdIn):
    client_id: UUID | None = None


class AddendumIn(IdIn):
    """Rascunho de aditivo: acréscimo ou supressão (RF-14, RF-38)."""

    kind: Literal["addition", "suppression"]
    title: Name
    change_request_id: UUID | None = None


class ItemIn(InputModel):
    id: UUID
    category: Category
    description: Description
    unit: Unit
    quantity: Quantity
    unit_cost: Money


class StageIn(InputModel):
    id: UUID
    name: Label
    target_stage_id: UUID | None = None  # só em supressão
    items: Annotated[list[ItemIn], Field(max_length=MAX_ITEMS)]


class BudgetIn(InputModel):
    """O rascunho inteiro: o que não vier deixa de existir."""

    lock_version: int
    client_id: UUID
    title: Name
    markup_percent: Markup
    discount_amount: Money
    valid_until: Day | None
    terms: Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)] | None
    stages: Annotated[list[StageIn], Field(max_length=MAX_STAGES)]


class SendIn(InputModel):
    lock_version: int


Decision = Literal["approved", "rejected"]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]


class DecisionIn(InputModel):
    """Resposta que chegou por outro meio, registrada pela equipe."""

    decision: Decision
    name: Name
    note: Note | None = None


class ShareLinkOut(BaseModel):
    url: str


class DecisionOut(BaseModel):
    name: str
    at: datetime
    via: DecidedVia
    note: str | None
    notified: bool | None  # nulo quando foi a própria equipe que registrou


class ItemOut(BaseModel):
    id: UUID
    category: Category
    description: str
    unit: str
    quantity: QuantityOut
    unit_cost: MoneyOut
    line_cost: MoneyOut
    line_price: MoneyOut


class StageOut(BaseModel):
    id: UUID
    name: str
    target_stage_id: UUID | None
    cost: MoneyOut
    price: MoneyOut
    items: list[ItemOut]


class RevisionOut(BaseModel):
    id: UUID
    revision: int
    status: Status


class BudgetOut(BaseModel):
    id: UUID
    number: int
    revision: int
    status: Status
    expired: bool
    kind: Kind
    project: ProjectRef | None
    change_request_id: UUID | None
    # só para quem pode: aceito, já em obra e sem parcelas valendo (RF-36)
    can_generate_receivables: bool
    title: str
    client: ClientRef
    markup_percent: MoneyOut
    margin_percent: MoneyOut  # a margem que o markup dá, antes do desconto (RN-03)
    discount_amount: MoneyOut
    cost_total: MoneyOut
    items_total: MoneyOut
    price_total: MoneyOut
    effective_margin: MoneyOut | None  # depois do desconto e do arredondamento (RN-28)
    valid_until: date | None
    terms: str | None
    stages: list[StageOut]
    sent_at: datetime | None
    email_sent_at: datetime | None
    decision: DecisionOut | None
    lock_version: int
    updated_at: datetime
    updated_by_name: str | None
    revisions: list[RevisionOut]


class BudgetRow(BaseModel):
    id: UUID
    number: int
    revision: int
    title: str
    client_name: str
    kind: Kind
    project_id: UUID | None
    status: Status
    expired: bool
    price_total: MoneyOut
    valid_until: date | None
    updated_at: datetime


class BudgetsOut(Page[BudgetRow]):
    pass


# o que o cliente vê: nenhum campo de custo, markup ou margem existe aqui (RN-08)


class OpenProposalIn(InputModel):
    token: Token


class ProposalDecisionIn(InputModel):
    token: Token
    decision: Decision
    name: Name
    note: Note | None = None
    revision: int  # a que a pessoa leu


# `closed`: aditivo de uma obra que já foi encerrada (RN-11)
Situation = Literal["open", "approved", "rejected", "expired", "superseded", "closed"]


class ProposalCompany(BaseModel):
    name: str
    phone: str | None
    email: str | None


class ProposalItem(BaseModel):
    description: str
    quantity: QuantityOut
    unit: str
    price: MoneyOut


class ProposalStage(BaseModel):
    name: str
    price: MoneyOut
    items: list[ProposalItem]


class ProposalOut(BaseModel):
    company: ProposalCompany
    kind: Kind
    number: int
    revision: int
    title: str
    client_name: str
    sent_at: datetime
    valid_until: date
    terms: str | None
    stages: list[ProposalStage]
    items_total: MoneyOut
    discount_amount: MoneyOut
    price_total: MoneyOut
    situation: Situation
    decided_by_name: str | None
    decided_at: datetime | None
