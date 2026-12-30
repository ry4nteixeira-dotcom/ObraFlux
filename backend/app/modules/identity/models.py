"""Tabelas de identidade (docs/DATABASE.md, seção 5). Só este módulo as usa."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import BigInteger, DateTime, FetchedValue, LargeBinary, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.modules.identity.schemas import AssignableRole, Role

Instant = DateTime(timezone=True)


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str]
    document: Mapped[str | None]
    phone: Mapped[str | None]
    email: Mapped[str | None]
    timezone: Mapped[str] = mapped_column(server_default=FetchedValue())
    cash_opening_balance: Mapped[Decimal | None]  # RN-37
    cash_opening_date: Mapped[date | None]
    updated_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())


class User(Base):
    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    email: Mapped[str]
    name: Mapped[str]
    password_hash: Mapped[str]
    email_verified_at: Mapped[datetime | None] = mapped_column(Instant)
    totp_nonce: Mapped[bytes | None] = mapped_column(LargeBinary)  # SEC-28
    totp_enabled_at: Mapped[datetime | None] = mapped_column(Instant)
    totp_last_step: Mapped[int | None] = mapped_column(BigInteger)
    updated_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())


class Membership(Base):
    __tablename__ = "memberships"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    user_id: Mapped[UUID]
    role: Mapped[Role] = mapped_column(String)
    disabled_at: Mapped[datetime | None] = mapped_column(Instant)
    created_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())


class LoginSession(Base):
    __tablename__ = "sessions"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    token_hash: Mapped[bytes] = mapped_column(LargeBinary)
    user_id: Mapped[UUID]
    organization_id: Mapped[UUID | None]
    last_seen_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(Instant)


class UserToken(Base):
    __tablename__ = "user_tokens"

    token_hash: Mapped[bytes] = mapped_column(LargeBinary, primary_key=True)
    user_id: Mapped[UUID]
    purpose: Mapped[str]
    expires_at: Mapped[datetime] = mapped_column(Instant)
    used_at: Mapped[datetime | None] = mapped_column(Instant)


class RecoveryCode(Base):
    __tablename__ = "user_recovery_codes"

    code_hash: Mapped[bytes] = mapped_column(LargeBinary, primary_key=True)
    user_id: Mapped[UUID]
    used_at: Mapped[datetime | None] = mapped_column(Instant)


class Invitation(Base):
    __tablename__ = "invitations"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID]
    email: Mapped[str]
    role: Mapped[AssignableRole] = mapped_column(String)
    token_hash: Mapped[bytes] = mapped_column(LargeBinary)
    invited_by: Mapped[UUID]
    expires_at: Mapped[datetime] = mapped_column(Instant)
    accepted_at: Mapped[datetime | None] = mapped_column(Instant)
    revoked_at: Mapped[datetime | None] = mapped_column(Instant)
    created_at: Mapped[datetime] = mapped_column(Instant, server_default=func.now())
