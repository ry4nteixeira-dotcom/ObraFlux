"""Contas e sessões (RF-01, RF-02)."""

from collections.abc import Collection
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Literal, cast
from uuid import UUID, uuid4

from sqlalchemy import Date, delete, func, select, text, update
from sqlalchemy import cast as sql_cast
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import set_context
from app.core.errors import AppError, field_error
from app.core.passwords import is_common
from app.core.security import (
    UNKNOWN_USER_HASH,
    hash_password,
    new_token,
    token_hash,
    verify_password,
)
from app.modules.identity.models import LoginSession, Membership, Organization, User, UserToken
from app.modules.identity.schemas import (
    LoginIn,
    MeOut,
    OrganizationRef,
    Role,
    SignupIn,
    UserOut,
)

SESSION_LIFETIME = timedelta(days=30)
SESSION_IDLE = timedelta(days=7)
TOUCH_AFTER = timedelta(minutes=10)  # não grava o último uso a cada pedido
TOKEN_LIFETIMES = {"verify_email": timedelta(hours=24), "reset_password": timedelta(hours=1)}


@dataclass(frozen=True)
class Actor:
    """Quem faz o pedido. Sem papel, não há empresa ativa."""

    user_id: UUID
    organization_id: UUID | None
    role: Role | None
    # o dia de hoje no fuso da empresa (RN-17, RN-38)
    company_day: date | None = None
    membership_id: UUID | None = None

    @property
    def company(self) -> UUID:
        if self.organization_id is None:  # as rotas já exigem papel; isto protege quem esquecer
            raise AppError(403, "forbidden")
        return self.organization_id

    @property
    def today(self) -> date:
        if self.company_day is None:
            raise AppError(403, "forbidden")
        return self.company_day


# o dia vira à meia-noite de cada empresa, não do servidor
COMPANY_DAY = sql_cast(func.timezone(Organization.timezone, func.now()), Date)


def _check_new_password(password: str) -> None:
    if is_common(password):
        raise field_error("password", "common_password")


def create_user(db: Session, email: str, name: str, password: str, verified: bool = False) -> User:
    _check_new_password(password)
    user = User(
        id=uuid4(),
        email=email,
        name=name,
        password_hash=hash_password(password),
        email_verified_at=datetime.now(UTC) if verified else None,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:  # outro cadastro com o mesmo e-mail chegou primeiro
        raise AppError(409, "email_in_use") from None
    return user


def signup(db: Session, data: SignupIn) -> tuple[User, UUID]:
    """Usuário, empresa e proprietário, juntos (RF-01)."""
    if user_by_email(db, data.email):
        raise AppError(409, "email_in_use")
    user = create_user(db, data.email, data.name, data.password)
    organization_id = uuid4()
    set_context(db, user.id, organization_id)
    db.add(Organization(id=organization_id, name=data.organization_name))
    db.flush()
    db.add(Membership(organization_id=organization_id, user_id=user.id, role="owner"))
    db.flush()
    return user, organization_id


def authenticate(db: Session, data: LoginIn) -> User:
    user = user_by_email(db, data.email)
    password_hash = user.password_hash if user else UNKNOWN_USER_HASH
    if not verify_password(password_hash, data.password) or user is None:
        raise AppError(401, "invalid_credentials")
    return user


def user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == email.lower()))


def organizations_of(db: Session, user_id: UUID) -> list[OrganizationRef]:
    rows = db.execute(
        select(Organization.id, Organization.name, Membership.role)
        .join(Membership, Membership.organization_id == Organization.id)
        .where(Membership.user_id == user_id, Membership.disabled_at.is_(None))
        .order_by(Membership.created_at, Organization.id)
    )
    return [OrganizationRef(id=row.id, name=row.name, role=row.role) for row in rows]


def first_organization(db: Session, user_id: UUID) -> UUID | None:
    set_context(db, user_id, None)
    found = organizations_of(db, user_id)
    return found[0].id if found else None


def start_session(db: Session, user_id: UUID, organization_id: UUID | None, old: str | None) -> str:
    """Token novo a cada entrada e a cada troca de empresa (SEC-04)."""
    if old:
        end_session(db, old)
    token = new_token()
    db.add(
        LoginSession(
            token_hash=token_hash(token),
            user_id=user_id,
            organization_id=organization_id,
            expires_at=datetime.now(UTC) + SESSION_LIFETIME,
        )
    )
    db.flush()
    return token


def end_session(db: Session, token: str) -> None:
    db.execute(delete(LoginSession).where(LoginSession.token_hash == token_hash(token)))


def resolve_session(db: Session, token: str) -> Actor | None:
    """Quem é o dono do cookie. A participação é conferida a cada pedido."""
    found = db.scalar(
        select(LoginSession).where(
            LoginSession.token_hash == token_hash(token),
            LoginSession.expires_at > func.now(),
            LoginSession.last_seen_at > func.now() - SESSION_IDLE,
        )
    )
    if found is None:
        return None
    set_context(db, found.user_id, None)
    active = None
    if found.organization_id:
        active = db.execute(
            select(Membership.id, Membership.role, COMPANY_DAY.label("day"))
            .join(Organization, Organization.id == Membership.organization_id)
            .where(
                Membership.organization_id == found.organization_id,
                Membership.user_id == found.user_id,
                Membership.disabled_at.is_(None),
            )
        ).one_or_none()
    if found.last_seen_at < datetime.now(UTC) - TOUCH_AFTER:
        found.last_seen_at = datetime.now(UTC)
    if active is None:
        return Actor(found.user_id, None, None)
    set_context(db, found.user_id, found.organization_id)
    return Actor(found.user_id, found.organization_id, active.role, active.day, active.id)


def me(db: Session, user_id: UUID, organization_id: UUID | None) -> MeOut:
    user = db.get_one(User, user_id)
    organizations = organizations_of(db, user_id)
    active = next((item for item in organizations if item.id == organization_id), None)
    return MeOut(
        user=UserOut(
            id=user.id,
            name=user.name,
            email=user.email,
            email_verified=user.email_verified_at is not None,
        ),
        organization=active,
        organizations=organizations,
    )


def create_user_token(db: Session, user_id: UUID, purpose: str) -> str:
    token = new_token()
    db.add(
        UserToken(
            token_hash=token_hash(token),
            user_id=user_id,
            purpose=purpose,
            expires_at=datetime.now(UTC) + TOKEN_LIFETIMES[purpose],
        )
    )
    db.flush()
    return token


def _use_token(db: Session, token: str, purpose: str) -> UUID:
    """Uso único: o mesmo comando marca e devolve, então dois pedidos não passam."""
    user_id = db.scalar(
        update(UserToken)
        .where(
            UserToken.token_hash == token_hash(token),
            UserToken.purpose == purpose,
            UserToken.used_at.is_(None),
            UserToken.expires_at > func.now(),
        )
        .values(used_at=func.now())
        .returning(UserToken.user_id)
    )
    if user_id is None:
        raise AppError(404, "invalid_token")
    return cast(UUID, user_id)


def verify_email(db: Session, token: str) -> None:
    user_id = _use_token(db, token, "verify_email")
    db.execute(
        update(User)
        .where(User.id == user_id, User.email_verified_at.is_(None))
        .values(email_verified_at=func.now())
    )


def password_reset_token(db: Session, email: str) -> tuple[str, str] | None:
    """E-mail e token, se houver conta. Quem chama responde igual nos dois casos."""
    user = user_by_email(db, email)
    if user is None:
        return None
    return user.email, create_user_token(db, user.id, "reset_password")


def unverified_email(db: Session, user_id: UUID) -> tuple[str, str] | None:
    user = db.get_one(User, user_id)
    if user.email_verified_at is not None:
        return None
    return user.email, create_user_token(db, user.id, "verify_email")


def reset_password(db: Session, token: str, password: str) -> None:
    _check_new_password(password)  # antes de gastar o link
    user_id = _use_token(db, token, "reset_password")
    # os outros links de senha já enviados deixam de valer
    db.execute(
        update(UserToken)
        .where(
            UserToken.user_id == user_id,
            UserToken.purpose == "reset_password",
            UserToken.used_at.is_(None),
        )
        .values(used_at=func.now())
    )
    db.execute(
        update(User)
        .where(User.id == user_id)
        .values(password_hash=hash_password(password), updated_at=func.now())
    )
    db.execute(delete(LoginSession).where(LoginSession.user_id == user_id))


# o que os outros módulos pedem


def require_verified_email(db: Session, actor: Actor) -> None:
    """Para convidar e para compartilhar orçamento (RF-01)."""
    if db.get_one(User, actor.user_id).email_verified_at is None:
        raise AppError(403, "email_not_verified")


def person_names(db: Session, company: UUID, users: Collection[UUID]) -> dict[UUID, str]:
    """Nomes de quem participa ou já participou da empresa."""
    rows = db.execute(
        select(User.id, User.name)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.organization_id == company, User.id.in_(users))
    )
    return {row.id: row.name for row in rows}


NEXT_NUMBER = text(
    "insert into org_counters (organization_id, kind, last_value) values (:company, :kind, 1) "
    "on conflict (organization_id, kind) do update set last_value = org_counters.last_value + 1 "
    "returning last_value"
)


def next_number(db: Session, company: UUID, kind: Literal["budget", "project"]) -> int:
    """Um comando só: dois pedidos ao mesmo tempo nunca recebem o mesmo número."""
    number: int = db.execute(NEXT_NUMBER, {"company": company, "kind": kind}).scalar_one()
    return number


@dataclass(frozen=True)
class CompanyCard:
    """A empresa como o cliente dela a vê, e o dia de hoje lá."""

    name: str
    phone: str | None
    email: str | None
    today: date


def company_card(db: Session, company: UUID) -> CompanyCard:
    row = db.execute(
        select(
            Organization.name, Organization.phone, Organization.email, COMPANY_DAY.label("today")
        ).where(Organization.id == company)
    ).one()
    return CompanyCard(row.name, row.phone, row.email, row.today)


def contact_email(db: Session, company: UUID, user_id: UUID) -> str | None:
    """O e-mail desta pessoa ou, se ela saiu do escritório, o do proprietário (RF-37).

    O aviso traz o valor da proposta, e o papel de campo nunca vê dinheiro (SEC-09).
    """
    email: str | None = db.scalar(
        select(User.email)
        .join(Membership, Membership.user_id == User.id)
        .where(
            Membership.organization_id == company,
            Membership.disabled_at.is_(None),
            Membership.role != "field",
            (Membership.user_id == user_id) | (Membership.role == "owner"),
        )
        .order_by((Membership.user_id == user_id).desc())
        .limit(1)
    )
    return email


def field_members(db: Session, company: UUID) -> list[tuple[UUID, str]]:
    """Quem tem o papel de campo agora: participação e nome (RF-39)."""
    rows = db.execute(
        select(Membership.id, User.name)
        .join(User, User.id == Membership.user_id)
        .where(
            Membership.organization_id == company,
            Membership.role == "field",
            Membership.disabled_at.is_(None),
        )
        .order_by(func.lower(User.name), Membership.id)
    )
    return [(row.id, row.name) for row in rows]
