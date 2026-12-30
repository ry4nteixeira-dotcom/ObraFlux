"""Entradas e saídas de obra. O papel de campo tem esquemas próprios, sem valor nenhum (SEC-09)."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator
from pydantic_core import PydanticCustomError

from app.core.schemas import Day, IdIn, InputModel, Money, MoneyOut, Name, Page
from app.modules.clients.schemas import Address, ClientRef

MAX_STAGES = 50  # para quem acrescenta à mão; aditivos aceitos podem passar disso
LONGEST_LIST = 500

ProjectStatus = Literal["planned", "active", "paused", "completed", "canceled"]
StatusFilter = Literal["open", "planned", "active", "paused", "completed", "canceled"]
RequestStatus = Literal["open", "declined", "done"]
StageName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Wish = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=2000)]


def _in_order(starts_on: date | None, due_on: date | None) -> None:
    if starts_on and due_on and due_on < starts_on:
        raise PydanticCustomError("due_before_start", "a entrega vem depois do começo")


class Dates(InputModel):
    starts_on: Day | None = None
    due_on: Day | None = None

    @field_validator("due_on")
    @classmethod
    def _due_after_start(cls, value: date | None, info: object) -> date | None:
        _in_order(getattr(info, "data", {}).get("starts_on"), value)
        return value


class ProjectStageIn(Dates):
    id: UUID
    name: StageName
    # vazio mantém o que já estava; o previsto que veio do orçamento não muda por aqui (RN-31)
    planned_cost: Money | None = None


class StagesIn(InputModel):
    stages: Annotated[list[ProjectStageIn], Field(max_length=LONGEST_LIST)]


class NewProjectIn(Dates, IdIn):
    """Obra que já estava em andamento, sem orçamento no ObraFlux (RF-12)."""

    client_id: UUID
    name: Name
    address: Address | None = None
    status: Literal["planned", "active"] = "planned"
    base_contract_amount: Money = Decimal("0.00")
    stages: Annotated[list[ProjectStageIn], Field(max_length=MAX_STAGES)] = []


class StartProjectIn(Dates, IdIn):
    """O resto vem do orçamento aprovado (RF-11)."""

    name: Name | None = None
    address: Address | None = None


class ProjectChange(InputModel):
    """Só o que vier é alterado."""

    name: Name | None = None
    address: Address | None = None
    base_contract_amount: Money | None = None
    starts_on: Day | None = None
    due_on: Day | None = None

    @model_validator(mode="after")
    def _required_stay(self) -> Self:
        for field in ("name", "base_contract_amount"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise PydanticCustomError("missing", "obrigatório")
        return self


class StatusIn(InputModel):
    status: ProjectStatus


class ProgressIn(InputModel):
    progress: Annotated[int, Field(ge=0, le=100, strict=True)]


class MembersIn(InputModel):
    membership_ids: Annotated[list[UUID], Field(max_length=200)]


class FieldMember(BaseModel):
    membership_id: UUID
    name: str
    has_access: bool


class FieldMembersOut(BaseModel):
    items: list[FieldMember]


class ChangeRequestIn(IdIn):
    description: Wish
    requested_on: Day


class ChangeRequestChange(InputModel):
    status: RequestStatus


class ChangeRequestOut(BaseModel):
    id: UUID
    description: str
    requested_on: date
    status: RequestStatus


class ChangeRequestsOut(BaseModel):
    items: list[ChangeRequestOut]


# o que o campo vê


class FieldProjectStageOut(BaseModel):
    id: UUID
    name: str
    progress: int
    progress_updated_at: datetime | None
    starts_on: date | None
    due_on: date | None
    overdue: bool


class FieldProjectOut(BaseModel):
    id: UUID
    number: int
    name: str
    client_name: str
    address: str | None
    status: ProjectStatus
    starts_on: date | None
    due_on: date | None
    overdue: bool
    progress: MoneyOut | None
    stages: list[FieldProjectStageOut]


class FieldProjectRow(BaseModel):
    id: UUID
    number: int
    name: str
    client_name: str
    status: ProjectStatus
    due_on: date | None
    overdue: bool
    progress: MoneyOut | None  # em %, com duas casas (RN-12)


class FieldProjectsOut(Page[FieldProjectRow]):
    pass


# o que o escritório vê


class ProjectStageOut(FieldProjectStageOut):
    planned_cost: MoneyOut
    from_budget: bool


class ProjectOut(BaseModel):
    id: UUID
    number: int
    name: str
    client: ClientRef
    address: str | None
    status: ProjectStatus
    next_statuses: list[ProjectStatus]
    starts_on: date | None
    due_on: date | None
    completed_on: date | None
    overdue: bool
    base_contract_amount: MoneyOut
    contracted: MoneyOut
    planned_cost: MoneyOut
    planned_margin: MoneyOut | None
    progress: MoneyOut | None
    stages: list[ProjectStageOut]


class ProjectRow(FieldProjectRow):
    contracted: MoneyOut
    planned_cost: MoneyOut


class ProjectsOut(Page[ProjectRow]):
    pass


class ProjectRef(BaseModel):
    """O que os outros módulos mostram da obra."""

    id: UUID
    name: str
    status: ProjectStatus
