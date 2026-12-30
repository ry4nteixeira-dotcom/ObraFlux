"""Entradas e saídas de identidade (specs/001-nucleo/data-model.md, "Limites de entrada")."""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, StringConstraints, field_validator

from app.core.schemas import Balance, Day, InputModel, MoneyOut

Role = Literal["owner", "admin", "manager", "field"]

Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
    ),
]
PersonName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
CompanyName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
NewPassword = Annotated[str, StringConstraints(min_length=12, max_length=128)]
OldPassword = Annotated[str, StringConstraints(min_length=1, max_length=128)]
Token = Annotated[str, StringConstraints(min_length=20, max_length=100)]


class SignupIn(InputModel):
    name: PersonName
    email: Email
    password: NewPassword
    organization_name: CompanyName


# o código do aplicativo ou um de recuperação, como a pessoa digitar
SecondFactor = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


class LoginIn(InputModel):
    email: Email
    password: OldPassword
    code: SecondFactor | None = None


class PasswordIn(InputModel):
    password: OldPassword


class CodeIn(InputModel):
    code: SecondFactor


class TwoFactorOffIn(InputModel):
    password: OldPassword
    code: SecondFactor


class TwoFactorOut(BaseModel):
    enabled: bool
    recovery_codes_left: int


class TwoFactorSetupOut(BaseModel):
    secret: str
    uri: str


class RecoveryCodesOut(BaseModel):
    recovery_codes: list[str]


class TokenIn(InputModel):
    token: Token


class EmailIn(InputModel):
    email: Email


class ResetPasswordIn(InputModel):
    token: Token
    password: NewPassword


class ActiveOrganizationIn(InputModel):
    organization_id: UUID


class UserOut(BaseModel):
    id: UUID
    name: str
    email: str
    email_verified: bool


class OrganizationRef(BaseModel):
    id: UUID
    name: str
    role: Role


class MeOut(BaseModel):
    user: UserOut
    organization: OrganizationRef | None
    organizations: list[OrganizationRef]


# quem se convida ou se promove: proprietário só pela passagem de propriedade
AssignableRole = Literal["admin", "manager", "field"]
Document = Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)]
Phone = Annotated[str, StringConstraints(strip_whitespace=True, max_length=30)]


class OrganizationOut(BaseModel):
    id: UUID
    name: str
    document: str | None
    phone: str | None
    email: str | None


class CashOpening(InputModel):
    """Quanto havia no caixa ao começar aquele dia (RN-37)."""

    balance: Balance
    date: Day


class CashOpeningOut(BaseModel):
    balance: MoneyOut
    date: date


class OrganizationIn(InputModel):
    """Só o que vier é alterado. O nome não pode ficar vazio; o resto pode ser apagado."""

    name: CompanyName | None = None
    document: Document | None = None
    phone: Phone | None = None
    email: Email | None = None

    @field_validator("name")
    @classmethod
    def _name_is_required(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("o nome é obrigatório")
        return value


class TransferIn(InputModel):
    membership_id: UUID


class MemberOut(BaseModel):
    id: UUID
    name: str
    email: str
    role: Role
    disabled: bool
    is_you: bool


class MembersOut(BaseModel):
    items: list[MemberOut]
    total: int
    page: int
    page_size: int


class MemberIn(InputModel):
    role: AssignableRole | None = None
    disabled: bool | None = None


class InvitationIn(InputModel):
    id: UUID | None = None  # gerado pela tela: repetir o envio não duplica
    email: Email
    role: AssignableRole


class InvitationOut(BaseModel):
    id: UUID
    email: str
    role: AssignableRole
    expires_at: datetime
    expired: bool


class InvitationsOut(BaseModel):
    items: list[InvitationOut]


class InvitationPreview(BaseModel):
    organization_name: str
    email: str
    role: AssignableRole
    has_account: bool


class AcceptInvitationIn(InputModel):
    token: Token
    name: PersonName | None = None
    password: NewPassword | None = None
