"""Entradas e saídas de equipe e diárias. O que o campo recebe não tem valor nenhum (SEC-09)."""

from datetime import date
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator
from pydantic_core import PydanticCustomError
from pydantic_core.core_schema import ValidationInfo

from app.core.schemas import Day, IdIn, InputModel, Money, MoneyOut, Name, Page, QuantityOut
from app.modules.identity.schemas import Phone
from app.modules.projects.schemas import ProjectRef

MAX_LOGS = 100  # por envio
MAX_CLOSING = 500
MAX_CREW = 200

Trade = Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)]
RoleNote = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
# zero tira a diária
Fraction = Literal["0", "0.5", "1", "1.5"]
LogStatus = Literal["open", "closed"]


# profissionais


class WorkerIn(IdIn):
    name: Name
    trade: Trade | None = None
    phone: Phone | None = None
    daily_rate: Money


class WorkerChange(InputModel):
    """Só o que vier é alterado. A diária nova não muda o que já foi registrado (RF-17)."""

    name: Name | None = None
    trade: Trade | None = None
    phone: Phone | None = None
    daily_rate: Money | None = None

    @model_validator(mode="after")
    def _required_stay(self) -> Self:
        for field in ("name", "daily_rate"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise PydanticCustomError("missing", "obrigatório")
        return self


class WorkerOut(BaseModel):
    id: UUID
    name: str
    trade: str | None
    phone: str | None
    daily_rate: MoneyOut
    archived: bool


class WorkersOut(Page[WorkerOut]):
    pass


# equipe da obra (RF-29)


class CrewMemberIn(InputModel):
    worker_id: UUID
    role_note: RoleNote | None = None
    starts_on: Day | None = None
    ends_on: Day | None = None

    @field_validator("ends_on")
    @classmethod
    def _end_after_start(cls, value: date | None, info: ValidationInfo) -> date | None:
        start = info.data.get("starts_on")
        if value and start and value < start:
            raise PydanticCustomError("end_before_start", "o fim vem depois do começo")
        return value


class CrewIn(InputModel):
    workers: Annotated[list[CrewMemberIn], Field(max_length=MAX_CREW)]


class CrewMemberOut(BaseModel):
    worker_id: UUID
    name: str
    trade: str | None
    role_note: str | None
    starts_on: date | None
    ends_on: date | None


class CrewOut(BaseModel):
    items: list[CrewMemberOut]


# o dia (RF-18)


class LogIn(InputModel):
    worker_id: UUID
    stage_id: UUID | None = None
    day_fraction: Fraction


class BatchIn(InputModel):
    """O que mudou no dia. O que não vier fica como está, e repetir não duplica."""

    project_id: UUID
    work_date: Day
    logs: Annotated[list[LogIn], Field(max_length=MAX_LOGS)]


class DayWorker(BaseModel):
    id: UUID
    name: str
    trade: str | None
    role_note: str | None
    assigned: bool
    # quanto já tem neste dia em outras obras, sem dizer quais (RN-41)
    elsewhere: QuantityOut


class DayLog(BaseModel):
    worker_id: UUID
    stage_id: UUID | None
    day_fraction: QuantityOut
    closed: bool
    editable: bool


class DaySheetOut(BaseModel):
    project_id: UUID
    date: date
    workers: list[DayWorker]
    logs: list[DayLog]


# diárias com valores, para o escritório


class Ref(BaseModel):
    id: UUID
    name: str


class LogOut(BaseModel):
    id: UUID
    worker: Ref
    project: ProjectRef
    stage: Ref | None
    work_date: date
    day_fraction: QuantityOut
    rate: MoneyOut
    amount: MoneyOut
    closed: bool
    entry_id: UUID | None


class LogsOut(Page[LogOut]):
    days_total: QuantityOut
    amount_total: MoneyOut


# fechamento (RF-19)


class PreviewIn(InputModel):
    project_id: UUID | None = None
    until: Day


class ClosingGroup(BaseModel):
    worker: Ref
    project: Ref
    stage: Ref | None
    days: QuantityOut
    amount: MoneyOut
    work_log_ids: list[UUID]


class PreviewOut(BaseModel):
    groups: list[ClosingGroup]
    total: MoneyOut
    # o que a pessoa viu: se algo mudar até ela confirmar, nada é fechado
    fingerprint: str
    more: bool


class ClosingIn(InputModel):
    work_log_ids: Annotated[list[UUID], Field(min_length=1, max_length=MAX_CLOSING)]
    fingerprint: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
    due_on: Day


class ClosingOut(BaseModel):
    entries: int
    total: MoneyOut
