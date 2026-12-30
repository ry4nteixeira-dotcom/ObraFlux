"""Entradas e saídas das contas (RF-15, RF-16, RF-36)."""

from datetime import date
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator
from pydantic_core import PydanticCustomError
from pydantic_core.core_schema import ValidationInfo

from app.core.schemas import Day, IdIn, InputModel, MoneyOut, Page, Price
from app.modules.projects.schemas import ProjectRef

MAX_INSTALLMENTS = 60

Direction = Literal["payable", "receivable"]
Origin = Literal["manual", "closing"]
Category = Literal[
    "material", "labor", "equipment", "subcontract", "tax", "overhead", "contract", "other"
]
PaymentMethod = Literal["pix", "cash", "transfer", "card", "boleto", "other"]
EntryStatus = Literal["open", "overdue", "paid", "canceled"]
# `not_canceled`: tudo o que vale, pago ou não; é o que forma o comprometido (RF-20)
StatusFilter = Literal["open", "overdue", "paid", "canceled", "not_canceled"]

Description = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=200)]
Counterparty = Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=500)]
Installments = Annotated[int, Field(ge=1, le=MAX_INSTALLMENTS, strict=True)]


class EntryIn(IdIn):
    """Uma conta, ou várias iguais mês a mês quando `installments` passa de 1."""

    direction: Direction
    project_id: UUID | None = None
    stage_id: UUID | None = None
    category: Category
    description: Description
    counterparty: Counterparty | None = None
    amount: Price
    issued_on: Day | None = None
    due_on: Day
    installments: Installments = 1

    @field_validator("category")
    @classmethod
    def _contract_is_income(cls, value: str, info: ValidationInfo) -> str:
        if value == "contract" and info.data.get("direction") == "payable":
            raise PydanticCustomError("wrong_category", "contrato é só para conta a receber")
        return value


class EntryChange(InputModel):
    """Só o que vier é alterado."""

    project_id: UUID | None = None
    stage_id: UUID | None = None
    category: Category | None = None
    description: Description | None = None
    counterparty: Counterparty | None = None
    amount: Price | None = None
    issued_on: Day | None = None
    due_on: Day | None = None

    @model_validator(mode="after")
    def _required_stay(self) -> Self:
        for field in ("category", "description", "amount", "issued_on", "due_on"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise PydanticCustomError("missing", "obrigatório")
        return self


class PayIn(InputModel):
    paid_on: Day
    payment_method: PaymentMethod


class CancelIn(InputModel):
    reason: Reason


class SplitIn(InputModel):
    """`amount` vai para o lançamento novo e sai do original (RN-15)."""

    new_id: UUID
    amount: Price
    due_on: Day


class StageRef(BaseModel):
    id: UUID
    name: str


class EntryOut(BaseModel):
    id: UUID
    direction: Direction
    origin: Origin
    project: ProjectRef | None
    stage: StageRef | None
    category: Category
    description: str
    counterparty: str | None
    amount: MoneyOut
    issued_on: date
    due_on: date
    status: EntryStatus
    paid_on: date | None
    payment_method: PaymentMethod | None
    installment_no: int | None
    installment_count: int | None
    cancel_reason: str | None


class NewEntriesOut(BaseModel):
    entries: list[EntryOut]


class EntriesOut(Page[EntryOut]):
    # a soma de tudo o que o filtro pegou, e não só desta página
    amount_total: MoneyOut


class ReceivablesIn(InputModel):
    count: Installments
    first_due_on: Day


class InstallmentOut(BaseModel):
    installment_no: int
    amount: MoneyOut
    due_on: date


class ReceivablesOut(BaseModel):
    installment_group: UUID
    entries: list[InstallmentOut]
