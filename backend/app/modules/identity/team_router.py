"""Rotas de empresa, pessoas e convites (docs/API.md)."""

from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response

from app.core.auth import (
    Admin,
    Db,
    MaybeSignedIn,
    Owner,
    Pages,
    SignedIn,
    client_ip,
    public,
    session_token,
    set_session_cookie,
    settings_of,
    throttle_of,
)
from app.core.db import set_context
from app.core.errors import AppError
from app.modules.identity import mail, service, team
from app.modules.identity.schemas import (
    AcceptInvitationIn,
    ActiveOrganizationIn,
    CashOpening,
    CashOpeningOut,
    InvitationIn,
    InvitationOut,
    InvitationPreview,
    InvitationsOut,
    MemberIn,
    MemberOut,
    MembersOut,
    MeOut,
    OrganizationIn,
    OrganizationOut,
    TokenIn,
    TransferIn,
)

router = APIRouter(prefix="/api/v1")

QUARTER = timedelta(minutes=15)
DAY = timedelta(days=1)


@router.post("/me/active-organization")
def switch_organization(
    data: ActiveOrganizationIn,
    request: Request,
    response: Response,
    actor: SignedIn,
    db: Db,
) -> MeOut:
    mine = {item.id for item in service.organizations_of(db, actor.user_id)}
    if data.organization_id not in mine:
        raise AppError(404, "not_found")
    token = service.start_session(db, actor.user_id, data.organization_id, session_token(request))
    set_session_cookie(response, request, token)
    set_context(db, actor.user_id, data.organization_id)
    return service.me(db, actor.user_id, data.organization_id)


@router.get("/organization")
def read_organization(actor: Admin, db: Db) -> OrganizationOut:
    return team.organization(db, actor)


@router.patch("/organization")
def change_organization(data: OrganizationIn, actor: Admin, db: Db) -> OrganizationOut:
    return team.update_organization(db, actor, data)


@router.patch("/organization/cash-opening")
def set_cash_opening(data: CashOpening, actor: Admin, db: Db) -> CashOpeningOut:
    return team.set_cash_opening(db, actor, data)


@router.post("/organization/transfer-ownership", status_code=204)
def transfer_ownership(data: TransferIn, actor: Owner, db: Db) -> None:
    team.transfer_ownership(db, actor, data.membership_id)


@router.get("/members")
def list_members(actor: Admin, db: Db, pages: Pages) -> MembersOut:
    return team.members(db, actor, pages.page, pages.page_size)


@router.patch("/members/{membership_id}")
def change_member(membership_id: UUID, data: MemberIn, actor: Admin, db: Db) -> MemberOut:
    return team.update_member(db, actor, membership_id, data)


@router.get("/invitations")
def list_invitations(actor: Admin, db: Db) -> InvitationsOut:
    return InvitationsOut(items=team.invitations(db, actor))


@router.post("/invitations", status_code=201)
def send_invitation(
    data: InvitationIn, request: Request, actor: Admin, db: Db, tasks: BackgroundTasks
) -> InvitationOut:
    invitation, token, company = team.invite(db, actor, data)
    # conta só o que vai mesmo sair: a recusa acima não gasta a cota
    throttle_of(request).check("email:org", str(actor.organization_id), 20, DAY, code="email_quota")
    origin = settings_of(request).app_origin
    mailer = request.app.state.mailer
    tasks.add_task(mail.send_invitation, mailer, origin, invitation.email, token, company)
    return invitation


@router.post("/invitations/{invitation_id}/revoke", status_code=204)
def revoke_invitation(invitation_id: UUID, actor: Admin, db: Db) -> None:
    team.revoke(db, actor, invitation_id)


# POST para o token ir no corpo: o caminho aparece no log de quem hospeda (SEC-11)
@router.post("/public/invitations", dependencies=[Depends(public)])
def open_invitation(data: TokenIn, request: Request, db: Db) -> InvitationPreview:
    throttle_of(request).check("invite-view:ip", client_ip(request), 30, QUARTER)
    return team.preview(db, data.token)


@router.post("/invitations/accept", dependencies=[Depends(public)])
def accept_invitation(
    data: AcceptInvitationIn,
    request: Request,
    response: Response,
    actor: MaybeSignedIn,
    db: Db,
) -> MeOut:
    throttle_of(request).check("invite-accept:ip", client_ip(request), 10, QUARTER)
    user_id, company = team.accept(db, data, actor)
    token = service.start_session(db, user_id, company, session_token(request))
    set_session_cookie(response, request, token)
    return service.me(db, user_id, company)
