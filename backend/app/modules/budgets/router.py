"""Rotas de orçamento (docs/API.md)."""

from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Request, Response

from app.core.auth import Admin, Db, Office, Pages, links_of, settings_of, throttle_of
from app.core.schemas import Search
from app.modules.budgets import notices, service
from app.modules.budgets.schemas import (
    AddendumIn,
    BudgetIn,
    BudgetOut,
    BudgetsOut,
    DecisionIn,
    DuplicateIn,
    NewBudgetIn,
    SendIn,
    ShareLinkOut,
    StatusFilter,
)
from app.modules.finance.schemas import ReceivablesIn, ReceivablesOut
from app.modules.projects.schemas import ProjectOut, StartProjectIn

router = APIRouter(prefix="/api/v1/budgets")
# o aditivo nasce da obra, mas é um orçamento
addenda_router = APIRouter(prefix="/api/v1/projects")

DAY = timedelta(days=1)


@router.get("")
def list_budgets(
    actor: Office,
    db: Db,
    pages: Pages,
    status: StatusFilter | None = None,
    client_id: UUID | None = None,
    project_id: UUID | None = None,
    search: Search = "",
) -> BudgetsOut:
    return service.budgets(db, actor, status, client_id, project_id, search, pages)


@router.post("", status_code=201)
def create_budget(data: NewBudgetIn, actor: Office, db: Db) -> BudgetOut:
    return service.create(db, actor, data)


@router.get("/{budget_id}")
def read_budget(budget_id: UUID, actor: Office, db: Db) -> BudgetOut:
    return service.read(db, actor, budget_id)


@router.put("/{budget_id}")
def save_budget(budget_id: UUID, data: BudgetIn, actor: Office, db: Db) -> BudgetOut:
    return service.save(db, actor, budget_id, data)


@router.delete("/{budget_id}", status_code=204)
def delete_budget(budget_id: UUID, actor: Office, db: Db) -> None:
    service.remove(db, actor, budget_id)


@router.post("/{budget_id}/duplicate", status_code=201)
def duplicate_budget(budget_id: UUID, data: DuplicateIn, actor: Office, db: Db) -> BudgetOut:
    return service.duplicate(db, actor, budget_id, data)


@router.post("/{budget_id}/revise", status_code=201)
def revise_budget(budget_id: UUID, actor: Office, db: Db) -> BudgetOut:
    return service.revise(db, actor, budget_id)


@router.post("/{budget_id}/send")
def send_budget(
    budget_id: UUID, data: SendIn, request: Request, actor: Office, db: Db
) -> BudgetOut:
    return service.send(db, actor, budget_id, data.lock_version, links_of(request))


@router.get("/{budget_id}/share-link")
def share_link(budget_id: UUID, request: Request, actor: Office, db: Db) -> ShareLinkOut:
    token = service.share_token(db, actor, budget_id, links_of(request))
    return ShareLinkOut(url=notices.proposal_url(settings_of(request).app_origin, token))


@router.post("/{budget_id}/decision")
def register_decision(budget_id: UUID, data: DecisionIn, actor: Office, db: Db) -> BudgetOut:
    return service.decide(db, actor, budget_id, data)


# o envio roda depois da resposta; a tela acompanha pela data que aparece no orçamento


@router.post("/{budget_id}/send-email", status_code=202, response_class=Response)
def email_proposal(
    budget_id: UUID, request: Request, actor: Office, db: Db, tasks: BackgroundTasks
) -> Response:
    message = notices.proposal_message(
        db, actor, budget_id, links_of(request), settings_of(request).app_origin
    )
    # a mesma cota dos convites: conta só o que vai mesmo sair (SEC-22)
    throttle_of(request).check("email:org", str(actor.company), 20, DAY, code="email_quota")
    tasks.add_task(notices.deliver, request.app, actor.company, message)
    return Response(status_code=202, background=tasks)


@router.post("/{budget_id}/notify-decision", status_code=202, response_class=Response)
def notify_decision(
    budget_id: UUID, request: Request, actor: Office, db: Db, tasks: BackgroundTasks
) -> Response:
    notices.require_pending(db, actor, budget_id)
    tasks.add_task(notices.tell_decision, request.app, actor.company, budget_id)
    return Response(status_code=202, background=tasks)


@router.post("/{budget_id}/start-project")
def start_project(budget_id: UUID, data: StartProjectIn, actor: Office, db: Db) -> ProjectOut:
    return service.start_project(db, actor, budget_id, data)


@router.post("/{budget_id}/receivables", status_code=201)
def generate_receivables(
    budget_id: UUID, data: ReceivablesIn, actor: Admin, db: Db
) -> ReceivablesOut:
    return service.generate_receivables(db, actor, budget_id, data)


@addenda_router.post("/{project_id}/addenda", status_code=201)
def add_addendum(project_id: UUID, data: AddendumIn, actor: Office, db: Db) -> BudgetOut:
    return service.add_addendum(db, actor, project_id, data)
