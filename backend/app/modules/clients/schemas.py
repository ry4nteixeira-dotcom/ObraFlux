"""Entradas e saídas de clientes."""

from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, StringConstraints, field_validator

from app.core.schemas import IdIn, InputModel, Name, Page
from app.modules.identity.schemas import Document, Email, Phone

Address = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
Notes = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


class ClientIn(IdIn):
    name: Name
    document: Document | None = None
    email: Email | None = None
    phone: Phone | None = None
    address: Address | None = None
    notes: Notes | None = None


class ClientChange(InputModel):
    """Só o que vier é alterado. O nome não pode ficar vazio; o resto pode ser apagado."""

    name: Name | None = None
    document: Document | None = None
    email: Email | None = None
    phone: Phone | None = None
    address: Address | None = None
    notes: Notes | None = None

    @field_validator("name")
    @classmethod
    def _name_is_required(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("o nome é obrigatório")
        return value


class ClientOut(BaseModel):
    id: UUID
    name: str
    document: str | None
    email: str | None
    phone: str | None
    address: str | None
    notes: str | None
    archived: bool


class ClientsOut(Page[ClientOut]):
    pass


class ClientRef(BaseModel):
    """O que os outros módulos mostram do cliente."""

    id: UUID
    name: str
    email: str | None
