"""Orçamentos: montar, revisar e enviar (RF-06 a RF-08, RF-23; RN-01 a RN-07)."""

from collections.abc import Sequence
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import ColumnElement, String, cast, delete, func, insert, or_, select
from sqlalchemy.orm import Session

from app.core.auth import Paging
from app.core.errors import AppError, field_error
from app.core.links import PublicLinks
from app.core.money import ZERO, check_amount, line_cost, line_price, margin_of
from app.core.search import contains
from app.core.security import token_hash
from app.modules.audit import service as audit
from app.modules.budgets.models import Budget, BudgetItem, BudgetStage
from app.modules.budgets.schemas import (
    MAX_ITEMS,
    AddendumIn,
    BudgetIn,
    BudgetOut,
    BudgetRow,
    BudgetsOut,
    DecidedVia,
    Decision,
    DecisionIn,
    DecisionOut,
    DuplicateIn,
    ItemOut,
    Kind,
    NewBudgetIn,
    RevisionOut,
    StageIn,
    StageOut,
    StatusFilter,
)
from app.modules.clients import service as clients
from app.modules.clients.schemas import ClientRef
from app.modules.finance import service as finance
from app.modules.finance.schemas import InstallmentOut, ReceivablesIn, ReceivablesOut
from app.modules.identity import service as identity
from app.modules.identity.service import Actor
from app.modules.projects import service as projects
from app.modules.projects.schemas import ProjectOut, StartProjectIn
from app.modules.projects.service import PlannedStage

Content = list[tuple[BudgetStage, list[BudgetItem]]]
Row = dict[str, Any]


# leitura


def content(db: Session, budget: Budget) -> Content:
    """Etapas e itens na ordem, em duas consultas, sejam quantos forem (RNF-14)."""
    stages = db.scalars(
        select(BudgetStage)
        .where(
            BudgetStage.organization_id == budget.organization_id,
            BudgetStage.budget_id == budget.id,
        )
        .order_by(BudgetStage.position)
    ).all()
    lines: dict[UUID, list[BudgetItem]] = {stage.id: [] for stage in stages}
    for line in db.scalars(
        select(BudgetItem)
        .where(
            BudgetItem.organization_id == budget.organization_id,
            BudgetItem.stage_id.in_(list(lines)),
        )
        .order_by(BudgetItem.position)
    ):
        lines[line.stage_id].append(line)
    return [(stage, lines[stage.id]) for stage in stages]


def is_expired(budget: Budget, today: date) -> bool:
    return budget.status == "sent" and budget.valid_until is not None and budget.valid_until < today


def total(values: Sequence[Decimal]) -> Decimal:
    return sum(values, ZERO)


def _stage_out(stage: BudgetStage, items: list[BudgetItem]) -> StageOut:
    return StageOut(
        id=stage.id,
        name=stage.name,
        target_stage_id=stage.target_stage_id,
        cost=total([line.line_cost for line in items]),
        price=total([line.line_price for line in items]),
        items=[
            ItemOut(
                id=line.id,
                category=line.category,
                description=line.description,
                unit=line.unit,
                quantity=line.quantity,
                unit_cost=line.unit_cost,
                line_cost=line.line_cost,
                line_price=line.line_price,
            )
            for line in items
        ],
    )


def _awaits_receivables(db: Session, budget: Budget) -> bool:
    """Aceito, já em obra e sem parcela valendo. Supressão não gera (RN-40, RN-45)."""
    if budget.status != "approved" or budget.project_id is None or budget.is_deduction:
        return False
    group = budget.installment_group
    return group is None or not finance.has_active(db, budget.organization_id, group)


def kind_of(budget: Budget) -> Kind:
    if not budget.is_addendum:
        return "contract"
    return "suppression" if budget.is_deduction else "addition"


def _decision_out(budget: Budget) -> DecisionOut | None:
    if budget.decided_at is None:
        return None
    assert budget.decided_by_name and budget.decided_via
    external = budget.decided_via == "public_link"
    return DecisionOut(
        name=budget.decided_by_name,
        at=budget.decided_at,
        via=budget.decided_via,
        note=budget.decision_note,
        notified=budget.decision_notified_at is not None if external else None,
    )


def _out(
    db: Session, actor: Actor, budget: Budget, revisions: Sequence[Budget] | None = None
) -> BudgetOut:
    company = budget.organization_id
    stages = [_stage_out(stage, items) for stage, items in content(db, budget)]
    if revisions is None:
        revisions = _revisions(db, company, Budget.number == budget.number)
    client = clients.refs(db, company, [budget.client_id])[budget.client_id]
    hundred = Decimal(100)
    margin = margin_of(hundred + budget.markup_percent, hundred)
    return BudgetOut(
        id=budget.id,
        number=budget.number,
        revision=budget.revision,
        status=budget.status,
        expired=is_expired(budget, actor.today),
        kind=kind_of(budget),
        project=projects.refs(db, company, [budget.project_id])[budget.project_id]
        if budget.project_id
        else None,
        change_request_id=budget.change_request_id,
        can_generate_receivables=actor.role in ("owner", "admin")
        and _awaits_receivables(db, budget),
        title=budget.title,
        client=client,
        markup_percent=budget.markup_percent,
        margin_percent=margin or ZERO,
        discount_amount=budget.discount_amount,
        cost_total=budget.cost_total,
        items_total=budget.price_total + budget.discount_amount,
        price_total=budget.price_total,
        effective_margin=margin_of(budget.price_total, budget.cost_total),
        valid_until=budget.valid_until,
        terms=budget.terms,
        stages=stages,
        sent_at=budget.sent_at,
        email_sent_at=budget.email_sent_at,
        decision=_decision_out(budget),
        lock_version=budget.lock_version,
        updated_at=budget.updated_at,
        updated_by_name=identity.person_names(db, company, [budget.updated_by]).get(
            budget.updated_by
        ),
        revisions=[
            RevisionOut(id=item.id, revision=item.revision, status=item.status)
            for item in revisions
        ],
    )


def _revisions(db: Session, company: UUID, same_number: ColumnElement[bool]) -> Sequence[Budget]:
    return db.scalars(
        select(Budget)
        .where(Budget.organization_id == company, same_number)
        .order_by(Budget.revision.desc())
    ).all()


def read(db: Session, actor: Actor, budget_id: UUID) -> BudgetOut:
    number = (
        select(Budget.number)
        .where(Budget.id == budget_id, Budget.organization_id == actor.company)
        .scalar_subquery()
    )
    revisions = _revisions(db, actor.company, Budget.number == number)
    found = next((item for item in revisions if item.id == budget_id), None)
    if found is None:
        raise AppError(404, "not_found")
    return _out(db, actor, found, revisions)


def _status_filter(status: StatusFilter, today: date) -> ColumnElement[bool]:
    late = Budget.valid_until < today
    if status == "expired":
        return (Budget.status == "sent") & late
    if status == "sent":
        return (Budget.status == "sent") & ~late
    return Budget.status == status


def budgets(
    db: Session,
    actor: Actor,
    status: StatusFilter | None,
    client_id: UUID | None,
    project_id: UUID | None,
    search: str,
    pages: Paging,
) -> BudgetsOut:
    """Uma linha por número, a da última revisão: as outras são histórico."""
    where = [Budget.organization_id == actor.company, Budget.status != "superseded"]
    if status:
        where.append(_status_filter(status, actor.today))
    if client_id:
        where.append(Budget.client_id == client_id)
    if project_id:
        where.append(Budget.project_id == project_id)
    if search:
        where.append(
            or_(
                contains(search, Budget.title),
                cast(Budget.number, String) == search,
                Budget.client_id.in_(clients.ids_named(actor.company, search)),
            )
        )
    count = db.scalar(select(func.count()).select_from(Budget).where(*where))
    rows = db.scalars(
        select(Budget)
        .where(*where)
        .order_by(Budget.number.desc(), Budget.revision.desc())
        .limit(pages.page_size)
        .offset(pages.offset)
    ).all()
    names = clients.refs(db, actor.company, {row.client_id for row in rows})
    return BudgetsOut(
        items=[
            BudgetRow(
                id=row.id,
                number=row.number,
                revision=row.revision,
                title=row.title,
                client_name=names[row.client_id].name,
                kind=kind_of(row),
                project_id=row.project_id,
                status=row.status,
                expired=is_expired(row, actor.today),
                price_total=row.price_total,
                valid_until=row.valid_until,
                updated_at=row.updated_at,
            )
            for row in rows
        ],
        total=count or 0,
        page=pages.page,
        page_size=pages.page_size,
    )


# rascunho


def _locked(db: Session, actor: Actor, budget_id: UUID) -> Budget:
    found = db.scalar(
        select(Budget)
        .where(Budget.id == budget_id, Budget.organization_id == actor.company)
        .with_for_update()
    )
    if found is None:
        raise AppError(404, "not_found")
    return found


def _open_draft(db: Session, actor: Actor, budget_id: UUID, lock_version: int) -> Budget:
    """O rascunho que a pessoa está vendo, travado até o fim do pedido."""
    budget = _locked(db, actor, budget_id)
    if budget.status != "draft":
        raise AppError(409, "budget_not_editable")
    if budget.lock_version != lock_version:
        raise AppError(409, "stale_version")
    return budget


def create(db: Session, actor: Actor, data: NewBudgetIn) -> BudgetOut:
    client = clients.for_new_work(db, actor.company, data.client_id)
    budget = Budget(
        id=data.id or uuid4(),
        organization_id=actor.company,
        number=identity.next_number(db, actor.company, "budget"),
        client_id=client.id,
        title=data.title,
        valid_until=data.valid_until,
        created_by=actor.user_id,
        updated_by=actor.user_id,
    )
    db.add(budget)
    db.flush()
    return _out(db, actor, budget)


def _refuse_repeated_ids(stages: list[StageIn]) -> None:
    seen: set[UUID] = set()
    for index, stage in enumerate(stages):
        places = [(stage.id, f"stages.{index}.id")]
        places += [(line.id, f"stages.{index}.items.{n}.id") for n, line in enumerate(stage.items)]
        for found, field in places:
            if found in seen:
                raise field_error(field, "repeated_id")
            seen.add(found)


def _check_targets(db: Session, budget: Budget, stages: list[StageIn]) -> None:
    """Só a supressão aponta etapas, e só da obra dela (RN-45). O rascunho pode esperar."""
    pointed = [(index, stage.target_stage_id) for index, stage in enumerate(stages)]
    pointed = [(index, target) for index, target in pointed if target]
    if not pointed:
        return
    known: set[UUID] = set()
    if budget.is_deduction and budget.project_id:
        known = projects.stage_ids(db, budget.organization_id, budget.project_id)
    for index, target in pointed:
        if target not in known:
            raise field_error(f"stages.{index}.target_stage_id", "wrong_stage")


def _calculate(company: UUID, budget_id: UUID, data: BudgetIn) -> tuple[list[Row], list[Row]]:
    """As linhas do banco, já com custo e preço (RN-01)."""
    if sum(len(stage.items) for stage in data.stages) > MAX_ITEMS:
        raise field_error("stages", "too_many_items")
    _refuse_repeated_ids(data.stages)
    stages: list[Row] = []
    items: list[Row] = []
    for position, stage in enumerate(data.stages):
        stages.append(
            {
                "id": stage.id,
                "organization_id": company,
                "budget_id": budget_id,
                "position": position,
                "name": stage.name,
                "target_stage_id": stage.target_stage_id,
            }
        )
        for index, line in enumerate(stage.items):
            field = f"stages.{position}.items.{index}.unit_cost"
            cost = check_amount(line_cost(line.quantity, line.unit_cost), field)
            items.append(
                line.model_dump()
                | {
                    "organization_id": company,
                    "stage_id": stage.id,
                    "position": index,
                    "line_cost": cost,
                    "line_price": check_amount(line_price(cost, data.markup_percent), field),
                }
            )
    return stages, items


def save(db: Session, actor: Actor, budget_id: UUID, data: BudgetIn) -> BudgetOut:
    budget = _open_draft(db, actor, budget_id, data.lock_version)
    if data.client_id != budget.client_id:
        if budget.is_addendum:  # o cliente do aditivo é o da obra
            raise field_error("client_id", "client_locked")
        clients.for_new_work(db, actor.company, data.client_id)
    _check_targets(db, budget, data.stages)
    stages, items = _calculate(actor.company, budget.id, data)
    cost = check_amount(total([line["line_cost"] for line in items]), "cost_total")
    prices = check_amount(total([line["line_price"] for line in items]), "price_total")
    if data.discount_amount > prices:  # RN-02
        raise field_error("discount_amount", "discount_exceeds_sum")

    budget.client_id = data.client_id
    budget.title = data.title
    budget.markup_percent = data.markup_percent
    budget.discount_amount = data.discount_amount
    budget.valid_until = data.valid_until
    budget.terms = data.terms or None
    budget.cost_total = cost
    budget.price_total = prices - data.discount_amount
    _touch(budget, actor)
    db.execute(delete(BudgetStage).where(BudgetStage.budget_id == budget.id))
    if stages:
        db.execute(insert(BudgetStage), stages)
    if items:
        db.execute(insert(BudgetItem), items)
    db.flush()
    db.expire_all()
    return read(db, actor, budget_id)


def _touch(budget: Budget, actor: Actor) -> None:
    budget.lock_version += 1
    budget.updated_by = actor.user_id
    budget.updated_at = datetime.now(UTC)


def remove(db: Session, actor: Actor, budget_id: UUID) -> None:
    budget = _locked(db, actor, budget_id)
    if budget.status != "draft" or budget.revision != 1:  # RN-07
        raise AppError(409, "budget_not_deletable")
    db.delete(budget)
    db.flush()


# duplicar, revisar e enviar


def _copy(db: Session, actor: Actor, source: Budget, **changes: Any) -> Budget:
    """Rascunho com o mesmo conteúdo, que passa a ter identidade própria."""
    valid = source.valid_until
    copy = Budget(
        **{
            "id": uuid4(),
            "organization_id": source.organization_id,
            "client_id": source.client_id,
            "title": source.title,
            "markup_percent": source.markup_percent,
            "discount_amount": source.discount_amount,
            "cost_total": source.cost_total,
            "price_total": source.price_total,
            "valid_until": valid if valid and valid >= actor.today else None,
            "terms": source.terms,
            "project_id": source.project_id,
            "is_addendum": source.is_addendum,
            "is_deduction": source.is_deduction,
            "change_request_id": source.change_request_id,
            "created_by": actor.user_id,
            "updated_by": actor.user_id,
        }
        | changes
    )
    source_content = content(db, source)
    db.add(copy)
    db.flush()
    stages: list[Row] = []
    items: list[Row] = []
    for stage, lines in source_content:
        stage_id = uuid4()
        stages.append(
            {
                "id": stage_id,
                "organization_id": copy.organization_id,
                "budget_id": copy.id,
                "position": stage.position,
                "name": stage.name,
                "target_stage_id": stage.target_stage_id if copy.is_deduction else None,
            }
        )
        items += [
            {
                "id": uuid4(),
                "organization_id": copy.organization_id,
                "stage_id": stage_id,
                "position": line.position,
                "category": line.category,
                "description": line.description,
                "unit": line.unit,
                "quantity": line.quantity,
                "unit_cost": line.unit_cost,
                "line_cost": line.line_cost,
                "line_price": line.line_price,
            }
            for line in lines
        ]
    if stages:
        db.execute(insert(BudgetStage), stages)
    if items:
        db.execute(insert(BudgetItem), items)
    return copy


def duplicate(db: Session, actor: Actor, budget_id: UUID, data: DuplicateIn) -> BudgetOut:
    """Outro orçamento, com número novo (RF-07)."""
    source = _locked(db, actor, budget_id)
    client: ClientRef = clients.for_new_work(db, actor.company, data.client_id or source.client_id)
    copy = _copy(
        db,
        actor,
        source,
        id=data.id or uuid4(),
        number=identity.next_number(db, actor.company, "budget"),
        client_id=client.id,
        valid_until=None,
        # sem vínculo com obra: a cópia de um aditivo é um orçamento comum
        project_id=None,
        is_addendum=False,
        is_deduction=False,
        change_request_id=None,
    )
    return _out(db, actor, copy)


def revise(db: Session, actor: Actor, budget_id: UUID) -> BudgetOut:
    """O enviado ou recusado vira histórico, e nasce o rascunho da revisão seguinte (RF-08)."""
    source = _locked(db, actor, budget_id)
    if source.status not in ("sent", "rejected"):
        raise AppError(409, "budget_not_revisable")
    source.status = "superseded"
    db.flush()  # o banco só aceita uma revisão aberta por número
    copy = _copy(db, actor, source, number=source.number, revision=source.revision + 1)
    audit.record(db, actor.company, actor.user_id, "budget.revised", "budget", copy.id)
    return _out(db, actor, copy)


def _missing(budget: Budget, lines: Content, today: date) -> list[dict[str, str]]:
    """Tudo que falta para enviar, de uma vez (RN-05)."""
    found = []
    empty = not any(items for _, items in lines)
    if empty:
        found.append({"field": "stages", "code": "missing"})
    for index, (stage, items) in enumerate(lines):
        if not stage.name:
            found.append({"field": f"stages.{index}.name", "code": "missing"})
        if budget.is_deduction and stage.target_stage_id is None:
            found.append({"field": f"stages.{index}.target_stage_id", "code": "missing"})
        found += [
            {"field": f"stages.{index}.items.{n}.description", "code": "missing"}
            for n, line in enumerate(items)
            if not line.description
        ]
    if not empty and budget.price_total <= 0:
        found.append({"field": "price_total", "code": "must_be_positive"})
    if budget.valid_until is None or budget.valid_until < today:
        found.append({"field": "valid_until", "code": "must_be_today_or_later"})
    return found


def send(
    db: Session, actor: Actor, budget_id: UUID, lock_version: int, links: PublicLinks
) -> BudgetOut:
    """Congela a revisão e cria o link dela. O que se envia é o que a pessoa estava vendo."""
    identity.require_verified_email(db, actor)
    budget = _open_draft(db, actor, budget_id, lock_version)
    missing = _missing(budget, content(db, budget), actor.today)
    if missing:
        raise AppError(422, "budget_incomplete", missing)
    budget.status = "sent"
    budget.sent_at = datetime.now(UTC)
    budget.sent_by = actor.user_id
    budget.share_nonce = links.new_nonce()
    budget.share_token_hash = token_hash(links.token(budget.id, budget.share_nonce))
    _touch(budget, actor)
    audit.record(db, actor.company, actor.user_id, "budget.sent", "budget", budget.id)
    db.flush()
    return _out(db, actor, budget)


# link e decisão


def find(db: Session, company: UUID, budget_id: UUID) -> Budget:
    found = db.scalar(
        select(Budget).where(Budget.id == budget_id, Budget.organization_id == company)
    )
    if found is None:
        raise AppError(404, "not_found")
    return found


def share_token(db: Session, actor: Actor, budget_id: UUID, links: PublicLinks) -> str:
    budget = find(db, actor.company, budget_id)
    if budget.share_nonce is None:
        raise AppError(409, "budget_not_sent")
    return links.token(budget.id, budget.share_nonce)


def open_for_answer(db: Session, actor: Actor, budget_id: UUID) -> Budget:
    """A proposta que ainda espera resposta: só essa vai por e-mail."""
    budget = find(db, actor.company, budget_id)
    if budget.status != "sent" or is_expired(budget, actor.today):
        raise AppError(409, "budget_not_open")
    return budget


def settle(
    db: Session,
    budget: Budget,
    decision: Decision,
    name: str,
    note: str | None,
    via: DecidedVia,
    actor_id: UUID | None,
    today: date,
) -> None:
    """A resposta do cliente, por qualquer caminho. Quem chama já travou o orçamento."""
    if budget.status in ("approved", "rejected"):
        raise AppError(409, "budget_decided")
    if budget.status == "superseded":
        raise AppError(409, "budget_superseded")
    if budget.status != "sent":
        raise AppError(409, "budget_not_sent")
    # recusar uma proposta vencida só registra o que já aconteceu; aceitar pede versão nova (RN-06)
    if is_expired(budget, today) and (decision == "approved" or via == "public_link"):
        raise AppError(409, "budget_expired")
    if decision == "approved" and budget.is_addendum:
        _apply(db, budget)
    budget.status = decision
    budget.decided_at = datetime.now(UTC)
    budget.decided_by_name = name
    budget.decided_via = via
    budget.decision_note = note or None
    audit.record(
        db,
        budget.organization_id,
        actor_id,
        f"budget.{decision}",
        "budget",
        budget.id,
        {"via": via},
    )
    db.flush()


def _planned(db: Session, budget: Budget) -> list[PlannedStage]:
    return [
        PlannedStage(stage.id, stage.name, total([line.line_cost for line in items]))
        for stage, items in content(db, budget)
    ]


def _apply(db: Session, budget: Budget) -> None:
    """O aditivo aceito muda o contrato e as etapas juntos, ou nada muda (RN-10, RN-45)."""
    assert budget.project_id
    project = projects.lock_for_contract(db, budget.organization_id, budget.project_id)
    if budget.is_deduction:
        cuts = []
        for stage, items in content(db, budget):
            assert stage.target_stage_id  # conferido ao enviar
            cuts.append((stage.target_stage_id, total([line.line_cost for line in items])))
        projects.shrink(db, project, cuts, budget.price_total)
    else:
        projects.grow(db, project, _planned(db, budget))
    if budget.change_request_id:
        projects.finish_request(db, budget.change_request_id)


def add_addendum(db: Session, actor: Actor, project_id: UUID, data: AddendumIn) -> BudgetOut:
    """Rascunho ligado à obra. Só muda o contrato depois de aceito (RF-14, RF-38, RN-31)."""
    project = projects.lock_for_contract(db, actor.company, project_id)
    request_id = data.change_request_id
    if request_id:
        projects.request_of(db, project, request_id)
    budget = Budget(
        id=data.id or uuid4(),
        organization_id=actor.company,
        number=identity.next_number(db, actor.company, "budget"),
        client_id=project.client_id,
        project_id=project.id,
        is_addendum=True,
        is_deduction=data.kind == "suppression",
        change_request_id=request_id,
        title=data.title,
        created_by=actor.user_id,
        updated_by=actor.user_id,
    )
    db.add(budget)
    db.flush()
    return _out(db, actor, budget)


def start_project(db: Session, actor: Actor, budget_id: UUID, data: StartProjectIn) -> ProjectOut:
    """Uma obra por orçamento: repetir devolve a que já existe (RF-11, RN-11)."""
    budget = _locked(db, actor, budget_id)
    if budget.status != "approved" or budget.is_addendum:
        raise AppError(409, "budget_not_ready")
    if budget.project_id is None:
        project = projects.start(
            db, actor, budget.client_id, budget.title, _planned(db, budget), data
        )
        budget.project_id = project.id
        db.flush()
    return projects.out(db, actor, budget.project_id)


def generate_receivables(
    db: Session, actor: Actor, budget_id: UUID, data: ReceivablesIn
) -> ReceivablesOut:
    """As parcelas do que o cliente aceitou, uma vez por orçamento (RF-36, RN-40)."""
    budget = _locked(db, actor, budget_id)
    if budget.status != "approved" or budget.project_id is None or budget.is_deduction:
        raise AppError(409, "budget_not_ready")
    if not _awaits_receivables(db, budget):
        raise AppError(409, "already_generated")
    client = clients.refs(db, actor.company, [budget.client_id])[budget.client_id]
    group, made = finance.add_receivables(
        db,
        actor,
        budget.project_id,
        budget.title,
        client.name,
        budget.price_total,
        data.count,
        data.first_due_on,
    )
    budget.installment_group = group
    db.flush()
    return ReceivablesOut(
        installment_group=group,
        entries=[
            InstallmentOut(
                installment_no=entry.installment_no, amount=entry.amount, due_on=entry.due_on
            )
            for entry in made
            if entry.installment_no
        ],
    )


def decide(db: Session, actor: Actor, budget_id: UUID, data: DecisionIn) -> BudgetOut:
    budget = _locked(db, actor, budget_id)
    settle(db, budget, data.decision, data.name, data.note, "internal", actor.user_id, actor.today)
    return _out(db, actor, budget)
