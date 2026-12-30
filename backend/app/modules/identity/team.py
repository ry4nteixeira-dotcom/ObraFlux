"""Empresa, pessoas e convites (RF-03, RF-04; docs/REQUIREMENTS.md, seção 3).

Toda consulta filtra a empresa ativa, além do RLS: a política de `memberships` também deixa a
pessoa ver as próprias participações em outras empresas.
"""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import set_context
from app.core.errors import AppError, field_error
from app.core.security import new_token, token_hash
from app.modules.audit import service as audit
from app.modules.identity import service
from app.modules.identity.models import Invitation, Membership, Organization, User
from app.modules.identity.schemas import (
    AcceptInvitationIn,
    CashOpening,
    CashOpeningOut,
    InvitationIn,
    InvitationOut,
    InvitationPreview,
    MemberIn,
    MemberOut,
    MembersOut,
    OrganizationIn,
    OrganizationOut,
)
from app.modules.identity.service import Actor

INVITATION_LIFETIME = timedelta(days=7)
RESOLVE = text("select organization_id, invitation_id from resolve_invitation_token(:hash)")


# empresa


def _organization_out(organization: Organization) -> OrganizationOut:
    return OrganizationOut(
        id=organization.id,
        name=organization.name,
        document=organization.document,
        phone=organization.phone,
        email=organization.email,
    )


def organization(db: Session, actor: Actor) -> OrganizationOut:
    return _organization_out(db.get_one(Organization, actor.company))


def update_organization(db: Session, actor: Actor, data: OrganizationIn) -> OrganizationOut:
    found = db.get_one(Organization, actor.company)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(found, field, value or None)
    found.updated_at = datetime.now(UTC)
    db.flush()
    return _organization_out(found)


def set_cash_opening(db: Session, actor: Actor, data: CashOpening) -> CashOpeningOut:
    """O saldo do caixa conta a partir daqui (RF-27, RN-37)."""
    if data.date > actor.today:
        raise field_error("date", "future_day")
    found = db.get_one(Organization, actor.company)
    found.cash_opening_balance = data.balance
    found.cash_opening_date = data.date
    found.updated_at = datetime.now(UTC)
    audit.record(
        db,
        actor.company,
        actor.user_id,
        "cash.opening_changed",
        "organization",
        found.id,
        {"balance": f"{data.balance:.2f}", "date": data.date.isoformat()},
    )
    db.flush()
    return CashOpeningOut(balance=data.balance, date=data.date)


# pessoas


def _member_out(membership: Membership, user: User, actor: Actor) -> MemberOut:
    return MemberOut(
        id=membership.id,
        name=user.name,
        email=user.email,
        role=membership.role,
        disabled=membership.disabled_at is not None,
        is_you=user.id == actor.user_id,
    )


def members(db: Session, actor: Actor, page: int, page_size: int) -> MembersOut:
    mine = Membership.organization_id == actor.company
    total = db.scalar(select(func.count()).select_from(Membership).where(mine))
    rows = db.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(mine)
        .order_by(Membership.created_at, Membership.id)
        .limit(page_size)
        .offset((page - 1) * page_size)
    )
    items = [_member_out(membership, user, actor) for membership, user in rows]
    return MembersOut(items=items, total=total or 0, page=page, page_size=page_size)


def _locked_member(db: Session, actor: Actor, membership_id: UUID) -> Membership:
    found = db.scalar(
        select(Membership)
        .where(Membership.id == membership_id, Membership.organization_id == actor.company)
        .with_for_update()
    )
    if found is None:
        raise AppError(404, "not_found")
    return found


def update_member(db: Session, actor: Actor, membership_id: UUID, data: MemberIn) -> MemberOut:
    company = actor.company
    target = _locked_member(db, actor, membership_id)
    if target.role == "owner":
        raise AppError(409, "owner_protected")
    if target.user_id == actor.user_id:
        raise AppError(409, "self_change")

    def note(action: str, details: dict[str, str] | None = None) -> None:
        audit.record(db, company, actor.user_id, action, "membership", target.id, details)

    if data.role and data.role != target.role:
        note("membership.role_changed", {"from": target.role, "to": data.role})
        target.role = data.role
    if data.disabled is not None and data.disabled != (target.disabled_at is not None):
        target.disabled_at = datetime.now(UTC) if data.disabled else None
        note("membership.disabled" if data.disabled else "membership.enabled")
    db.flush()
    return _member_out(target, db.get_one(User, target.user_id), actor)


def transfer_ownership(db: Session, actor: Actor, membership_id: UUID) -> None:
    company = actor.company
    current = db.scalar(
        select(Membership)
        .where(Membership.organization_id == company, Membership.user_id == actor.user_id)
        .with_for_update()
    )
    target = _locked_member(db, actor, membership_id)
    if current is None or current.role != "owner":  # outro pedido chegou antes
        raise AppError(403, "forbidden")
    if target.disabled_at is not None:
        raise AppError(404, "not_found")
    if target.id == current.id:
        raise AppError(409, "self_change")
    current.role = "admin"
    db.flush()  # o banco só aceita um proprietário por vez
    target.role = "owner"
    audit.record(db, company, actor.user_id, "ownership.transferred", "membership", target.id)


# convites


def _expired(invitation: Invitation) -> bool:
    return invitation.expires_at <= datetime.now(UTC)


def _invitation_out(invitation: Invitation) -> InvitationOut:
    return InvitationOut(
        id=invitation.id,
        email=invitation.email,
        role=invitation.role,
        expires_at=invitation.expires_at,
        expired=_expired(invitation),
    )


def _pending(db: Session, company: UUID) -> list[Invitation]:
    return list(
        db.scalars(
            select(Invitation)
            .where(
                Invitation.organization_id == company,
                Invitation.accepted_at.is_(None),
                Invitation.revoked_at.is_(None),
            )
            .order_by(Invitation.created_at.desc())
            .limit(100)
        )
    )


def invitations(db: Session, actor: Actor) -> list[InvitationOut]:
    return [_invitation_out(item) for item in _pending(db, actor.company)]


def invite(db: Session, actor: Actor, data: InvitationIn) -> tuple[InvitationOut, str, str]:
    """Devolve o convite, o token do link e o nome da empresa, para o e-mail depois do commit."""
    company = actor.company
    service.require_verified_email(db, actor)
    if data.id and db.get(Invitation, data.id):
        raise AppError(409, "already_exists")
    member = db.scalar(
        select(Membership.id)
        .join(User, User.id == Membership.user_id)
        .where(
            Membership.organization_id == company,
            Membership.disabled_at.is_(None),
            func.lower(User.email) == data.email,
        )
    )
    if member:
        raise AppError(409, "already_member")
    old = db.scalar(
        select(Invitation).where(
            Invitation.organization_id == company,
            func.lower(Invitation.email) == data.email,
            Invitation.accepted_at.is_(None),
            Invitation.revoked_at.is_(None),
        )
    )
    if old and not _expired(old):
        raise AppError(409, "invitation_pending")
    if old:
        old.revoked_at = datetime.now(UTC)
        db.flush()

    token = new_token()
    now = datetime.now(UTC)
    invitation = Invitation(
        id=data.id or uuid4(),
        organization_id=company,
        email=data.email,
        role=data.role,
        token_hash=token_hash(token),
        invited_by=actor.user_id,
        created_at=now,
        expires_at=now + INVITATION_LIFETIME,
    )
    db.add(invitation)
    try:
        db.flush()
    except IntegrityError:  # o mesmo convite enviado duas vezes ao mesmo tempo
        raise AppError(409, "invitation_pending") from None
    audit.record(db, company, actor.user_id, "invitation.sent", "invitation", invitation.id)
    name = db.get_one(Organization, company).name
    return _invitation_out(invitation), token, name


def revoke(db: Session, actor: Actor, invitation_id: UUID) -> None:
    company = actor.company
    found = db.scalar(
        select(Invitation).where(
            Invitation.id == invitation_id,
            Invitation.organization_id == company,
            Invitation.accepted_at.is_(None),
            Invitation.revoked_at.is_(None),
        )
    )
    if found is None:
        raise AppError(404, "not_found")
    found.revoked_at = datetime.now(UTC)
    audit.record(db, company, actor.user_id, "invitation.revoked", "invitation", found.id)


def _open_invitation(db: Session, token: str, user_id: UUID | None) -> Invitation:
    """Traduz o token em empresa e convite, e só então abre o contexto dela."""
    found = db.execute(RESOLVE, {"hash": token_hash(token)}).one_or_none()
    if found is None:
        raise AppError(404, "invalid_token")
    set_context(db, user_id, found.organization_id)
    invitation = db.scalar(
        select(Invitation).where(Invitation.id == found.invitation_id).with_for_update()
    )
    if invitation is None or invitation.accepted_at or invitation.revoked_at:
        raise AppError(404, "invalid_token")
    return invitation


def preview(db: Session, token: str) -> InvitationPreview:
    invitation = _open_invitation(db, token, None)
    company = db.get_one(Organization, invitation.organization_id)
    return InvitationPreview(
        organization_name=company.name,
        email=invitation.email,
        role=invitation.role,
        has_account=service.user_by_email(db, invitation.email) is not None,
    )


def accept(db: Session, data: AcceptInvitationIn, actor: Actor | None) -> tuple[UUID, UUID]:
    """Devolve a pessoa e a empresa em que ela entrou. Nunca cria empresa (RF-03)."""
    invitation = _open_invitation(db, data.token, actor.user_id if actor else None)
    company = invitation.organization_id
    if actor:
        user = db.get_one(User, actor.user_id)
        if user.email.lower() != invitation.email.lower():
            raise AppError(403, "email_mismatch")
    elif service.user_by_email(db, invitation.email):
        raise AppError(409, "login_required")
    else:
        missing = [
            {"field": field, "code": "missing"}
            for field, value in (("name", data.name), ("password", data.password))
            if not value
        ]
        if missing:
            raise AppError(422, "validation_error", missing)
        assert data.name and data.password
        user = service.create_user(db, invitation.email, data.name, data.password)
    # o convite chegou a este e-mail: fica confirmado
    user.email_verified_at = user.email_verified_at or datetime.now(UTC)

    set_context(db, user.id, company)
    membership = db.scalar(
        select(Membership).where(
            Membership.organization_id == company, Membership.user_id == user.id
        )
    )
    if membership is None:
        membership = Membership(
            id=uuid4(), organization_id=company, user_id=user.id, role=invitation.role
        )
        db.add(membership)
    elif membership.disabled_at is not None:
        membership.disabled_at = None
        membership.role = invitation.role
    invitation.accepted_at = datetime.now(UTC)
    db.flush()
    audit.record(db, company, user.id, "membership.joined", "membership", membership.id)
    return user.id, company
