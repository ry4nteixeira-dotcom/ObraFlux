"""Ligar, conferir e desligar a segunda etapa (SEC-28)."""

import hashlib
import secrets
import time
from typing import cast
from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.core.errors import AppError, field_error
from app.core.security import token_hash, verify_password
from app.core.totp import TwoFactor, matching_step
from app.modules.audit import service as audit
from app.modules.identity.models import LoginSession, RecoveryCode, User
from app.modules.identity.schemas import TwoFactorOut, TwoFactorSetupOut
from app.modules.identity.service import Actor

RECOVERY_CODES = 8


def _recovery_hash(code: str) -> bytes:
    # aceita como a pessoa copiar do papel: maiúsculas, espaços ou traços
    return hashlib.sha256("".join(code.split()).replace("-", "").lower().encode()).digest()


def _new_recovery_code() -> str:
    raw = secrets.token_hex(8)  # 64 bits
    return "-".join(raw[start : start + 4] for start in range(0, len(raw), 4))


def _use_app_code(db: Session, keys: TwoFactor, user: User, code: str) -> bool:
    if user.totp_nonce is None:
        return False
    step = matching_step(keys.secret(user.id, user.totp_nonce), code, time.time())
    if step is None:
        return False
    # um código vale uma vez: o mesmo comando confere e anota, então dois pedidos não passam
    used = db.scalar(
        update(User)
        .where(
            User.id == user.id,
            (User.totp_last_step.is_(None)) | (User.totp_last_step < step),
        )
        .values(totp_last_step=step)
        .returning(User.id)
    )
    return used is not None


def _use_recovery_code(db: Session, user_id: UUID, code: str) -> bool:
    used = db.scalar(
        update(RecoveryCode)
        .where(
            RecoveryCode.code_hash == _recovery_hash(code),
            RecoveryCode.user_id == user_id,
            RecoveryCode.used_at.is_(None),
        )
        .values(used_at=func.now())
        .returning(RecoveryCode.user_id)
    )
    return used is not None


def accepts(db: Session, keys: TwoFactor, user: User, code: str) -> bool:
    """O código do aplicativo ou um de recuperação. Quem serve é gasto."""
    return _use_app_code(db, keys, user, code.replace(" ", "")) or _use_recovery_code(
        db, user.id, code
    )


def _person_with_password(db: Session, user_id: UUID, password: str) -> User:
    user = db.get_one(User, user_id)
    if not verify_password(user.password_hash, password):
        # 422, e não 401: a sessão continua valendo
        raise field_error("password", "wrong_password")
    return user


def _note(db: Session, actor: Actor, action: str) -> None:
    if actor.organization_id:
        audit.record(db, actor.organization_id, actor.user_id, action, "user", actor.user_id)


def status(db: Session, user_id: UUID) -> TwoFactorOut:
    enabled = db.get_one(User, user_id).totp_enabled_at is not None
    left = db.scalar(
        select(func.count())
        .select_from(RecoveryCode)
        .where(RecoveryCode.user_id == user_id, RecoveryCode.used_at.is_(None))
    )
    return TwoFactorOut(enabled=enabled, recovery_codes_left=cast(int, left) if enabled else 0)


def setup(db: Session, keys: TwoFactor, user_id: UUID, password: str) -> TwoFactorSetupOut:
    """Mostra o segredo. Nada muda na entrada até um código ser confirmado."""
    user = _person_with_password(db, user_id, password)
    if user.totp_enabled_at is not None:
        raise AppError(409, "two_factor_already_on")
    user.totp_nonce = keys.new_nonce()
    db.flush()
    secret = keys.secret(user.id, user.totp_nonce)
    return TwoFactorSetupOut(secret=keys.readable(secret), uri=keys.uri(secret, user.email))


def enable(
    db: Session, keys: TwoFactor, actor: Actor, code: str, current_session: str
) -> list[str]:
    user = db.get_one(User, actor.user_id)
    if user.totp_enabled_at is not None:
        raise AppError(409, "two_factor_already_on")
    if not _use_app_code(db, keys, user, code.replace(" ", "")):
        raise field_error("code", "invalid_code")
    user.totp_enabled_at = func.now()
    codes = [_new_recovery_code() for _ in range(RECOVERY_CODES)]
    db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    db.add_all(RecoveryCode(code_hash=_recovery_hash(item), user_id=user.id) for item in codes)
    # quem já estava dentro em outro lugar entra de novo, agora com o código
    db.execute(
        delete(LoginSession).where(
            LoginSession.user_id == user.id,
            LoginSession.token_hash != token_hash(current_session),
        )
    )
    _note(db, actor, "user.two_factor_enabled")
    db.flush()
    return codes


def disable(db: Session, keys: TwoFactor, actor: Actor, password: str, code: str) -> None:
    user = _person_with_password(db, actor.user_id, password)
    if user.totp_enabled_at is None:
        return
    if not accepts(db, keys, user, code):
        raise field_error("code", "invalid_code")
    db.execute(
        update(User)
        .where(User.id == user.id)
        .values(totp_nonce=None, totp_enabled_at=None, totp_last_step=None)
    )
    db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    _note(db, actor, "user.two_factor_disabled")
