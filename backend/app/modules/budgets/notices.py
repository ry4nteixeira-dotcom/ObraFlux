"""E-mails de proposta e de decisão (RF-24, RF-37). Saem depois do commit, em transação própria.

Links montados com APP_ORIGIN, nunca com o Host (SEC-24). O token vai depois do `#`, que o navegador
não manda ao servidor: não aparece em log de acesso (SEC-11).
"""

from dataclasses import dataclass
from uuid import UUID

from fastapi import FastAPI
from sqlalchemy import func, update
from sqlalchemy.orm import Session

from app.core.db import RequestContext
from app.core.email import one_line
from app.core.errors import AppError
from app.core.links import PublicLinks
from app.core.money import reais
from app.modules.budgets import service
from app.modules.budgets.models import Budget
from app.modules.clients import service as clients
from app.modules.identity import service as identity
from app.modules.identity.service import Actor


@dataclass(frozen=True)
class Message:
    """Um e-mail pronto e a coluna que guarda quando ele saiu."""

    budget_id: UUID
    column: str
    to: str
    subject: str
    text: str
    reply_to: str | None = None


def proposal_url(origin: str, token: str) -> str:
    return f"{origin}/proposta#{token}"


def proposal_message(
    db: Session, actor: Actor, budget_id: UUID, links: PublicLinks, origin: str
) -> Message:
    budget = service.open_for_answer(db, actor, budget_id)
    client = clients.refs(db, actor.company, [budget.client_id])[budget.client_id]
    if client.email is None:
        raise AppError(409, "client_without_email")
    company = identity.company_card(db, actor.company)
    name, title = one_line(company.name), one_line(budget.title)
    assert budget.valid_until and budget.share_nonce
    url = proposal_url(origin, links.token(budget.id, budget.share_nonce))
    return Message(
        budget_id=budget.id,
        column="email_sent_at",
        to=client.email,
        subject=f"Proposta de {name}: {title}",
        text=f"{name} enviou uma proposta para {one_line(client.name)}.\n\n"
        f"{title}\nTotal: {reais(budget.price_total)}\n"
        f"Vale até {budget.valid_until:%d/%m/%Y}\n\n"
        f"Para ver o que está incluído e responder, abra:\n{url}\n\n"
        "O link é só seu. Se tiver dúvida, responda a este e-mail.",
        reply_to=company.email,
    )


def _pending(budget: Budget) -> bool:
    return budget.decided_via == "public_link" and budget.decision_notified_at is None


def require_pending(db: Session, actor: Actor, budget_id: UUID) -> None:
    if not _pending(service.find(db, actor.company, budget_id)):
        raise AppError(409, "nothing_to_notify")


def _decision_message(db: Session, company: UUID, budget_id: UUID, origin: str) -> Message | None:
    budget = service.find(db, company, budget_id)
    assert budget.sent_by and budget.decided_by_name
    to = identity.contact_email(db, company, budget.sent_by)
    if to is None or not _pending(budget):
        return None
    who, title = one_line(budget.decided_by_name), one_line(budget.title)
    accepted = budget.status == "approved"
    verb = "aceitou" if accepted else "recusou"
    note = f"\nMotivo: {one_line(budget.decision_note)}\n" if budget.decision_note else ""
    following = "Agora dá para iniciar a obra" if accepted else "Dá para preparar outra versão"
    return Message(
        budget_id=budget.id,
        column="decision_notified_at",
        to=to,
        subject=f"Proposta {'aceita' if accepted else 'recusada'}: {title}",
        text=f"{who} {verb} a proposta {budget.number}, {title}, "
        f"de {reais(budget.price_total)}.\n{note}\n"
        f"{following}:\n{origin}/orcamentos/{budget.id}",
    )


def deliver(app: FastAPI, company: UUID, message: Message) -> None:
    """Envia e, só se saiu, grava quando. Uma falha aqui não desfaz nada."""
    sent = app.state.mailer.send(message.to, message.subject, message.text, message.reply_to)
    if not sent:
        return
    context = RequestContext(None, company)
    with app.state.sessions(info={"context": context}) as db, db.begin():
        db.execute(
            update(Budget)
            .where(Budget.id == message.budget_id, Budget.organization_id == company)
            .values({message.column: func.now()})
        )


def tell_decision(app: FastAPI, company: UUID, budget_id: UUID) -> None:
    """Avisa quem enviou a proposta, ou o proprietário se essa pessoa saiu (RF-37)."""
    context = RequestContext(None, company)
    with app.state.sessions(info={"context": context}) as db, db.begin():
        message = _decision_message(db, company, budget_id, app.state.settings.app_origin)
    if message:
        deliver(app, company, message)
