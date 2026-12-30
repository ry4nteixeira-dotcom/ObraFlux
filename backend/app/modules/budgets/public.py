"""A proposta vista pelo cliente, por link e sem conta (RF-09, RF-10; RN-08; SEC-10)."""

from datetime import date
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.db import set_context
from app.core.errors import AppError
from app.core.security import token_hash
from app.modules.budgets import service
from app.modules.budgets.models import Budget
from app.modules.budgets.schemas import (
    ProposalCompany,
    ProposalDecisionIn,
    ProposalItem,
    ProposalOut,
    ProposalStage,
    Situation,
)
from app.modules.clients import service as clients
from app.modules.identity import service as identity
from app.modules.identity.service import CompanyCard
from app.modules.projects import service as projects

RESOLVE = text("select organization_id, budget_id from resolve_budget_token(:hash)")


def _open(db: Session, token: str, lock: bool) -> Budget:
    """Traduz o token em empresa e orçamento, e só então abre o contexto dela."""
    found = db.execute(RESOLVE, {"hash": token_hash(token)}).one_or_none()
    if found is None:
        raise AppError(404, "invalid_token")
    set_context(db, None, found.organization_id)
    query = select(Budget).where(Budget.id == found.budget_id)
    budget = db.scalar(query.with_for_update() if lock else query)
    if budget is None:
        raise AppError(404, "invalid_token")
    return budget


def _situation(db: Session, budget: Budget, today: date) -> Situation:
    if budget.status == "sent" and budget.is_addendum and budget.project_id:
        project = projects.refs(db, budget.organization_id, [budget.project_id])
        if project[budget.project_id].status in ("completed", "canceled"):
            return "closed"
    if service.is_expired(budget, today):
        return "expired"
    if budget.status == "sent":
        return "open"
    assert budget.status != "draft"  # rascunho não tem link
    return budget.status


def _out(db: Session, budget: Budget, company: CompanyCard) -> ProposalOut:
    assert budget.sent_at and budget.valid_until
    client = clients.refs(db, budget.organization_id, [budget.client_id])[budget.client_id]
    stages = [
        ProposalStage(
            name=stage.name,
            price=service.total([line.line_price for line in items]),
            items=[
                ProposalItem(
                    description=line.description,
                    quantity=line.quantity,
                    unit=line.unit,
                    price=line.line_price,
                )
                for line in items
            ],
        )
        for stage, items in service.content(db, budget)
        if items  # etapa vazia não diz nada ao cliente
    ]
    return ProposalOut(
        company=ProposalCompany(name=company.name, phone=company.phone, email=company.email),
        kind=service.kind_of(budget),
        number=budget.number,
        revision=budget.revision,
        title=budget.title,
        client_name=client.name,
        sent_at=budget.sent_at,
        valid_until=budget.valid_until,
        terms=budget.terms,
        stages=stages,
        items_total=budget.price_total + budget.discount_amount,
        discount_amount=budget.discount_amount,
        price_total=budget.price_total,
        situation=_situation(db, budget, company.today),
        decided_by_name=budget.decided_by_name,
        decided_at=budget.decided_at,
    )


def view(db: Session, token: str) -> ProposalOut:
    budget = _open(db, token, lock=False)
    return _out(db, budget, identity.company_card(db, budget.organization_id))


def decide(db: Session, data: ProposalDecisionIn) -> tuple[ProposalOut, UUID, UUID]:
    """Devolve a visão do cliente, a empresa e o orçamento, para o aviso depois do commit."""
    budget = _open(db, data.token, lock=True)
    company = identity.company_card(db, budget.organization_id)
    if data.revision != budget.revision:
        raise AppError(409, "stale_version")
    service.settle(
        db, budget, data.decision, data.name, data.note, "public_link", None, company.today
    )
    return _out(db, budget, company), budget.organization_id, budget.id
