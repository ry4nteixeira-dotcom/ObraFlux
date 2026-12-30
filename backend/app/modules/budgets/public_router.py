"""Rotas da proposta, abertas por link (docs/API.md)."""

from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, Request

from app.core.auth import Db, client_ip, public, throttle_of
from app.modules.budgets import notices
from app.modules.budgets import public as proposals
from app.modules.budgets.schemas import OpenProposalIn, ProposalDecisionIn, ProposalOut

router = APIRouter(prefix="/api/v1/public/budgets", dependencies=[Depends(public)])

QUARTER = timedelta(minutes=15)


# POST para o token ir no corpo: o caminho aparece no log de quem hospeda (SEC-11)
@router.post("")
def open_proposal(data: OpenProposalIn, request: Request, db: Db) -> ProposalOut:
    throttle_of(request).check("proposal-view:ip", client_ip(request), 60, QUARTER)
    return proposals.view(db, data.token)


@router.post("/decision")
def decide_proposal(
    data: ProposalDecisionIn, request: Request, db: Db, tasks: BackgroundTasks
) -> ProposalOut:
    throttle_of(request).check("proposal-decide:ip", client_ip(request), 10, QUARTER)
    seen, company, budget_id = proposals.decide(db, data)
    tasks.add_task(notices.tell_decision, request.app, company, budget_id)
    return seen
