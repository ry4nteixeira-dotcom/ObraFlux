"""Obras: iniciar, dividir em etapas, medir e encerrar (RF-11 a RF-13, RF-26, RF-39)."""

from collections.abc import Collection, Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import ColumnElement, Select, String, cast, delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.auth import Paging
from app.core.errors import AppError, field_error
from app.core.money import ZERO, cents, check_amount, margin_of
from app.core.search import contains
from app.modules.audit import service as audit
from app.modules.clients import service as clients
from app.modules.identity import service as identity
from app.modules.identity.service import Actor
from app.modules.projects.models import ChangeRequest, Project, ProjectMember, ProjectStage
from app.modules.projects.schemas import (
    MAX_STAGES,
    ChangeRequestIn,
    ChangeRequestOut,
    ChangeRequestsOut,
    FieldMember,
    FieldMembersOut,
    FieldProjectOut,
    FieldProjectRow,
    FieldProjectsOut,
    FieldProjectStageOut,
    NewProjectIn,
    ProjectChange,
    ProjectOut,
    ProjectRef,
    ProjectRow,
    ProjectsOut,
    ProjectStageIn,
    ProjectStageOut,
    ProjectStatus,
    RequestStatus,
    StartProjectIn,
    StatusFilter,
)
from app.modules.reports import service as reports

OPEN: tuple[ProjectStatus, ...] = ("planned", "active", "paused")
TRANSITIONS: dict[ProjectStatus, tuple[ProjectStatus, ...]] = {  # RN-43
    "planned": ("active", "canceled"),
    "active": ("paused", "completed", "canceled"),
    "paused": ("active", "completed", "canceled"),
    "completed": ("active",),
    "canceled": (),
}


# leitura


def _allowed(actor: Actor) -> list[ColumnElement[bool]]:
    """A empresa de quem pede e, para o campo, só as obras atribuídas (RF-39)."""
    where = [Project.organization_id == actor.company]
    if actor.role == "field":
        mine = select(ProjectMember.project_id).where(
            ProjectMember.organization_id == actor.company,
            ProjectMember.membership_id == actor.membership_id,
        )
        where.append(Project.id.in_(mine))
    return where


def _find(db: Session, actor: Actor, project_id: UUID, lock: bool = False) -> Project:
    query = select(Project).where(Project.id == project_id, *_allowed(actor))
    found = db.scalar(query.with_for_update(of=Project) if lock else query)
    if found is None:
        raise AppError(404, "not_found")
    return found


def _open(db: Session, actor: Actor, project_id: UUID) -> Project:
    """A obra travada, se ainda aceita mudança."""
    project = _find(db, actor, project_id, lock=True)
    if project.status not in OPEN:
        raise AppError(409, "project_closed")
    return project


def _stages(db: Session, company: UUID, projects: Collection[UUID]) -> Sequence[ProjectStage]:
    return db.scalars(
        select(ProjectStage)
        .where(ProjectStage.organization_id == company, ProjectStage.project_id.in_(projects))
        .order_by(ProjectStage.project_id, ProjectStage.position)
    ).all()


def progress_of(stages: Sequence[tuple[int, Decimal]]) -> Decimal | None:
    """Média pelo custo previsto; sem previsto, média simples (RN-12)."""
    if not stages:
        return None
    planned = sum((cost for _, cost in stages), ZERO)
    if planned == 0:
        return cents(Decimal(sum(done for done, _ in stages)) / len(stages))
    return cents(sum((done * cost for done, cost in stages), ZERO) / planned)


def is_overdue(project: Project, today: date) -> bool:
    return project.status in OPEN and project.due_on is not None and project.due_on < today


def _stage_overdue(stage: ProjectStage, today: date) -> bool:
    return stage.progress < 100 and stage.due_on is not None and stage.due_on < today


def next_statuses(actor: Actor, project: Project) -> list[ProjectStatus]:
    if project.status == "completed" and actor.role not in ("owner", "admin"):
        return []  # reabrir é de quem administra (RN-11)
    return list(TRANSITIONS[project.status])


def _measure(stages: Sequence[ProjectStage]) -> Decimal | None:
    return progress_of([(stage.progress, stage.planned_cost) for stage in stages])


def _out(db: Session, actor: Actor, project: Project) -> ProjectOut | FieldProjectOut:
    company, today = actor.company, actor.today
    stages = _stages(db, company, [project.id])
    client = clients.refs(db, company, [project.client_id])[project.client_id]
    seen = [
        FieldProjectStageOut(
            id=stage.id,
            name=stage.name,
            progress=stage.progress,
            progress_updated_at=stage.progress_updated_at,
            starts_on=stage.starts_on,
            due_on=stage.due_on,
            overdue=_stage_overdue(stage, today),
        )
        for stage in stages
    ]
    if actor.role == "field":
        return FieldProjectOut(
            id=project.id,
            number=project.number,
            name=project.name,
            client_name=client.name,
            address=project.address,
            status=project.status,
            starts_on=project.starts_on,
            due_on=project.due_on,
            overdue=is_overdue(project, today),
            progress=_measure(stages),
            stages=seen,
        )
    contracted = reports.contracted(db, company, [project.id])[project.id]
    planned = sum((stage.planned_cost for stage in stages), ZERO)
    return ProjectOut(
        id=project.id,
        number=project.number,
        name=project.name,
        client=client,
        address=project.address,
        status=project.status,
        next_statuses=next_statuses(actor, project),
        starts_on=project.starts_on,
        due_on=project.due_on,
        completed_on=project.completed_on,
        overdue=is_overdue(project, today),
        base_contract_amount=project.base_contract_amount,
        contracted=contracted,
        planned_cost=planned,
        planned_margin=margin_of(contracted, planned),
        progress=_measure(stages),
        stages=[
            ProjectStageOut(
                **shown.model_dump(),
                planned_cost=stage.planned_cost,
                from_budget=stage.budget_stage_id is not None,
            )
            for shown, stage in zip(seen, stages, strict=True)
        ],
    )


def read(db: Session, actor: Actor, project_id: UUID) -> ProjectOut | FieldProjectOut:
    return _out(db, actor, _find(db, actor, project_id))


def projects(
    db: Session,
    actor: Actor,
    status: StatusFilter | None,
    client_id: UUID | None,
    search: str,
    pages: Paging,
) -> ProjectsOut | FieldProjectsOut:
    company, today = actor.company, actor.today
    where = _allowed(actor)
    if status == "open":
        where.append(Project.status.in_(OPEN))
    elif status:
        where.append(Project.status == status)
    if client_id:
        where.append(Project.client_id == client_id)
    if search:
        where.append(
            or_(
                contains(search, Project.name, Project.address),
                cast(Project.number, String) == search,
                Project.client_id.in_(clients.ids_named(company, search)),
            )
        )
    total = db.scalar(select(func.count()).select_from(Project).where(*where))
    found = db.scalars(
        select(Project)
        .where(*where)
        # as que ainda andam vêm primeiro
        .order_by(Project.status.in_(OPEN).desc(), Project.number.desc())
        .limit(pages.page_size)
        .offset(pages.offset)
    ).all()
    ids = [project.id for project in found]
    names = clients.refs(db, company, {project.client_id for project in found})
    stages: dict[UUID, list[ProjectStage]] = {project_id: [] for project_id in ids}
    for stage in _stages(db, company, ids):
        stages[stage.project_id].append(stage)
    paging = {"total": total or 0, "page": pages.page, "page_size": pages.page_size}
    rows = [
        FieldProjectRow(
            id=project.id,
            number=project.number,
            name=project.name,
            client_name=names[project.client_id].name,
            status=project.status,
            due_on=project.due_on,
            overdue=is_overdue(project, today),
            progress=_measure(stages[project.id]),
        )
        for project in found
    ]
    if actor.role == "field":
        return FieldProjectsOut(items=rows, **paging)
    contracts = reports.contracted(db, company, ids)
    return ProjectsOut(
        items=[
            ProjectRow(
                **row.model_dump(),
                contracted=contracts[row.id],
                planned_cost=sum((stage.planned_cost for stage in stages[row.id]), ZERO),
            )
            for row in rows
        ],
        **paging,
    )


# cadastro


@dataclass(frozen=True)
class PlannedStage:
    """Uma etapa que chega de um orçamento aprovado."""

    budget_stage_id: UUID
    name: str
    planned_cost: Decimal


def _new(
    db: Session, actor: Actor, client_id: UUID, name: str, data: NewProjectIn | StartProjectIn
) -> Project:
    project = Project(
        id=data.id or uuid4(),
        organization_id=actor.company,
        number=identity.next_number(db, actor.company, "project"),
        client_id=client_id,
        name=name,
        address=data.address or None,
        starts_on=data.starts_on,
        due_on=data.due_on,
    )
    db.add(project)
    return project


def _refuse_repeated(stages: list[ProjectStageIn]) -> None:
    seen: set[UUID] = set()
    for index, stage in enumerate(stages):
        if stage.id in seen:
            raise field_error(f"stages.{index}.id", "repeated_id")
        seen.add(stage.id)


def create(db: Session, actor: Actor, data: NewProjectIn) -> ProjectOut | FieldProjectOut:
    client = clients.for_new_work(db, actor.company, data.client_id)
    _refuse_repeated(data.stages)
    project = _new(db, actor, client.id, data.name, data)
    project.status = data.status
    project.base_contract_amount = data.base_contract_amount
    db.flush()
    for position, stage in enumerate(data.stages):
        db.add(
            ProjectStage(
                id=stage.id,
                organization_id=actor.company,
                project_id=project.id,
                position=position,
                name=stage.name,
                planned_cost=stage.planned_cost or ZERO,
                starts_on=stage.starts_on,
                due_on=stage.due_on,
            )
        )
    db.flush()
    return _out(db, actor, project)


def update(
    db: Session, actor: Actor, project_id: UUID, data: ProjectChange
) -> ProjectOut | FieldProjectOut:
    project = _open(db, actor, project_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(project, field, value or None if field == "address" else value)
    if project.starts_on and project.due_on and project.due_on < project.starts_on:
        raise field_error("due_on", "due_before_start")
    project.updated_at = datetime.now(UTC)
    db.flush()
    if "base_contract_amount" in data.model_fields_set:  # RN-45
        if reports.contracted(db, actor.company, [project.id])[project.id] < 0:
            raise field_error("base_contract_amount", "below_suppressed")
    return _out(db, actor, project)


def change_status(
    db: Session, actor: Actor, project_id: UUID, status: ProjectStatus
) -> ProjectOut | FieldProjectOut:
    project = _find(db, actor, project_id, lock=True)
    if status not in TRANSITIONS[project.status]:
        raise AppError(409, "invalid_transition")
    if status not in next_statuses(actor, project):
        raise AppError(403, "forbidden")
    ending = status in ("completed", "canceled")
    if ending and reports.has_open_logs(db, actor.company, project.id):  # RN-13
        raise AppError(409, "open_work_logs")
    audit.record(
        db,
        actor.company,
        actor.user_id,
        "project.status_changed",
        "project",
        project.id,
        {"from": project.status, "to": status},
    )
    project.status = status
    project.completed_on = actor.today if status == "completed" else None
    project.updated_at = datetime.now(UTC)
    db.flush()
    return _out(db, actor, project)


# etapas


def _keep_contract(index: int, stage: ProjectStage, data: ProjectStageIn) -> None:
    """O previsto que veio do orçamento só muda por aditivo ou supressão (RN-31, RN-45)."""
    changed = data.planned_cost is not None and data.planned_cost != stage.planned_cost
    if changed and stage.budget_stage_id is not None:
        raise field_error(f"stages.{index}.planned_cost", "planned_from_budget")


def save_stages(
    db: Session, actor: Actor, project_id: UUID, stages: list[ProjectStageIn]
) -> ProjectOut | FieldProjectOut:
    """Troca a lista inteira, na ordem enviada. O progresso de cada uma continua."""
    _refuse_repeated(stages)
    project = _open(db, actor, project_id)
    current = {stage.id: stage for stage in _stages(db, actor.company, [project.id])}
    if len(stages) > max(MAX_STAGES, len(current)):
        raise field_error("stages", "too_long")
    leaving = set(current) - {stage.id for stage in stages}
    if any(current[stage_id].budget_stage_id for stage_id in leaving):
        raise AppError(409, "stage_from_budget")
    if leaving and reports.stages_in_use(db, actor.company, leaving):  # RN-14
        raise AppError(409, "stage_in_use")
    if leaving:
        db.execute(delete(ProjectStage).where(ProjectStage.id.in_(leaving)))
    for position, data in enumerate(stages):
        stage = current.get(data.id)
        if stage is None:
            stage = ProjectStage(id=data.id, organization_id=actor.company, project_id=project.id)
            db.add(stage)
        else:
            _keep_contract(position, stage, data)
        stage.position = position
        stage.name = data.name
        stage.starts_on = data.starts_on
        stage.due_on = data.due_on
        if data.planned_cost is not None:
            stage.planned_cost = data.planned_cost
        stage.updated_at = datetime.now(UTC)
    db.flush()
    return _out(db, actor, project)


def set_progress(
    db: Session, actor: Actor, project_id: UUID, stage_id: UUID, progress: int
) -> ProjectOut | FieldProjectOut:
    project = _open(db, actor, project_id)
    stage = db.scalar(
        select(ProjectStage).where(
            ProjectStage.id == stage_id, ProjectStage.project_id == project.id
        )
    )
    if stage is None:
        raise AppError(404, "not_found")
    if stage.progress != progress:
        stage.progress = progress
        stage.progress_updated_at = datetime.now(UTC)
    db.flush()
    return _out(db, actor, project)


# acesso de campo


def _members_out(db: Session, actor: Actor, project: Project) -> FieldMembersOut:
    chosen = set(
        db.scalars(
            select(ProjectMember.membership_id).where(ProjectMember.project_id == project.id)
        )
    )
    return FieldMembersOut(
        items=[
            FieldMember(membership_id=membership, name=name, has_access=membership in chosen)
            for membership, name in identity.field_members(db, actor.company)
        ]
    )


def members(db: Session, actor: Actor, project_id: UUID) -> FieldMembersOut:
    return _members_out(db, actor, _find(db, actor, project_id))


def set_members(db: Session, actor: Actor, project_id: UUID, chosen: list[UUID]) -> FieldMembersOut:
    """Quem do campo vê esta obra. Tirar daqui vale no pedido seguinte (RF-39)."""
    project = _find(db, actor, project_id, lock=True)
    known = {membership for membership, _ in identity.field_members(db, actor.company)}
    if not set(chosen) <= known:
        raise field_error("membership_ids", "not_field_member")
    db.execute(delete(ProjectMember).where(ProjectMember.project_id == project.id))
    for membership in set(chosen):
        db.add(
            ProjectMember(
                organization_id=actor.company, project_id=project.id, membership_id=membership
            )
        )
    audit.record(db, actor.company, actor.user_id, "project.access_changed", "project", project.id)
    db.flush()
    return _members_out(db, actor, project)


# alterações pedidas (RF-26): não mudam o contrato (RN-31)


def _request_out(request: ChangeRequest) -> ChangeRequestOut:
    return ChangeRequestOut(
        id=request.id,
        description=request.description,
        requested_on=request.requested_on,
        status=request.status,
    )


def requests(db: Session, actor: Actor, project_id: UUID) -> ChangeRequestsOut:
    project = _find(db, actor, project_id)
    rows = db.scalars(
        select(ChangeRequest)
        .where(ChangeRequest.project_id == project.id)
        .order_by(ChangeRequest.requested_on.desc(), ChangeRequest.created_at.desc())
        .limit(200)
    )
    return ChangeRequestsOut(items=[_request_out(row) for row in rows])


def add_request(
    db: Session, actor: Actor, project_id: UUID, data: ChangeRequestIn
) -> ChangeRequestOut:
    project = _open(db, actor, project_id)
    request = ChangeRequest(
        id=data.id or uuid4(),
        organization_id=actor.company,
        project_id=project.id,
        description=data.description,
        requested_on=data.requested_on,
        created_by=actor.user_id,
    )
    db.add(request)
    db.flush()
    return _request_out(request)


def answer_request(
    db: Session, actor: Actor, request_id: UUID, status: RequestStatus
) -> ChangeRequestOut:
    request = db.scalar(
        select(ChangeRequest).where(
            ChangeRequest.id == request_id, ChangeRequest.organization_id == actor.company
        )
    )
    if request is None:
        raise AppError(404, "not_found")
    request.status = status
    db.flush()
    return _request_out(request)


# o que os outros módulos pedem


def refs(db: Session, company: UUID, ids: Collection[UUID]) -> dict[UUID, ProjectRef]:
    rows = db.execute(
        select(Project.id, Project.name, Project.status).where(
            Project.organization_id == company, Project.id.in_(ids)
        )
    )
    return {row.id: ProjectRef(id=row.id, name=row.name, status=row.status) for row in rows}


def start(
    db: Session,
    actor: Actor,
    client_id: UUID,
    title: str,
    stages: Iterable[PlannedStage],
    data: StartProjectIn,
) -> Project:
    """A obra de um orçamento aprovado, com as etapas e os custos dele (RF-11)."""
    project = _new(db, actor, client_id, data.name or title, data)
    db.flush()
    _append(db, project, stages)
    return project


def out(db: Session, actor: Actor, project_id: UUID) -> ProjectOut:
    found = read(db, actor, project_id)
    assert isinstance(found, ProjectOut)  # só o escritório chega aqui
    return found


def _append(db: Session, project: Project, stages: Iterable[PlannedStage]) -> None:
    last = db.scalar(
        select(func.max(ProjectStage.position)).where(ProjectStage.project_id == project.id)
    )
    first = 0 if last is None else last + 1
    for position, stage in enumerate(stages, start=first):
        db.add(
            ProjectStage(
                organization_id=project.organization_id,
                project_id=project.id,
                budget_stage_id=stage.budget_stage_id,
                position=position,
                name=stage.name,
                planned_cost=stage.planned_cost,
            )
        )
    db.flush()


def lock_for_contract(db: Session, company: UUID, project_id: UUID) -> Project:
    """Para aditivo: a obra travada, e só se ainda aceita mudança (RN-11)."""
    project = db.scalar(
        select(Project)
        .where(Project.id == project_id, Project.organization_id == company)
        .with_for_update()
    )
    if project is None:
        raise AppError(404, "not_found")
    if project.status not in OPEN:
        raise AppError(409, "project_closed")
    return project


def visible(db: Session, actor: Actor, project_id: UUID) -> Project:
    """A obra, se quem pede pode vê-la: o campo, só as atribuídas."""
    return _find(db, actor, project_id)


def open_for_change(db: Session, actor: Actor, project_id: UUID) -> Project:
    return _open(db, actor, project_id)


def for_work(db: Session, actor: Actor, project_id: UUID) -> Project:
    """A obra travada, se pode receber diária: pausada não recebe (RN-43)."""
    project = _open(db, actor, project_id)
    if project.status == "paused":
        raise AppError(409, "project_paused")
    return project


def hold(db: Session, company: UUID, ids: Collection[UUID]) -> None:
    """Trava estas obras até o fim, mesmo encerradas, sem impedir quem só lança contas."""
    db.execute(
        select(Project.id)
        .where(Project.organization_id == company, Project.id.in_(ids))
        .order_by(Project.id)
        .with_for_update(read=True)
    ).all()


def for_new_work(db: Session, company: UUID, project_id: UUID) -> Project:
    """A obra que vai receber conta: ela não pode ser encerrada no mesmo instante."""
    project = db.scalar(
        select(Project)
        .where(Project.id == project_id, Project.organization_id == company)
        .with_for_update(read=True)
    )
    if project is None:
        raise AppError(404, "not_found")
    if project.status not in OPEN:
        raise AppError(409, "project_closed")
    return project


def grow(db: Session, project: Project, stages: Iterable[PlannedStage]) -> None:
    """Aditivo de acréscimo aprovado: as etapas dele entram na obra (RF-14)."""
    _append(db, project, stages)
    planned = db.scalar(
        select(func.sum(ProjectStage.planned_cost)).where(ProjectStage.project_id == project.id)
    )
    check_amount(planned or ZERO, "planned_cost")


def shrink(
    db: Session, project: Project, cuts: Iterable[tuple[UUID, Decimal]], price: Decimal
) -> None:
    """Supressão aprovada: contrato e previsto diminuem juntos, sem ficar negativos (RN-45)."""
    contract = reports.contracted(db, project.organization_id, [project.id])[project.id]
    if contract < price:
        raise AppError(409, "suppression_exceeds")
    stages = {stage.id: stage for stage in _stages(db, project.organization_id, [project.id])}
    for stage_id, cost in cuts:
        stage = stages[stage_id]
        if stage.planned_cost < cost:
            raise AppError(409, "suppression_exceeds")
        stage.planned_cost -= cost
        stage.updated_at = datetime.now(UTC)
    db.flush()


def stage_ids(db: Session, company: UUID, project_id: UUID) -> set[UUID]:
    return {stage.id for stage in _stages(db, company, [project_id])}


def stage_names(db: Session, company: UUID, ids: Collection[UUID]) -> dict[UUID, str]:
    rows = db.execute(
        select(ProjectStage.id, ProjectStage.name).where(
            ProjectStage.organization_id == company, ProjectStage.id.in_(ids)
        )
    )
    return {row.id: row.name for row in rows}


def ids_named(company: UUID, term: str) -> Select[UUID]:
    """Para a busca dos outros módulos, sem trazer a lista para cá."""
    return select(Project.id).where(
        Project.organization_id == company, contains(term, Project.name)
    )


def request_of(db: Session, project: Project, request_id: UUID) -> UUID:
    """O pedido que o aditivo atende precisa ser da mesma obra."""
    found = db.scalar(
        select(ChangeRequest.id).where(
            ChangeRequest.id == request_id, ChangeRequest.project_id == project.id
        )
    )
    if found is None:
        raise AppError(404, "not_found")
    return found


def finish_request(db: Session, request_id: UUID) -> None:
    """O aditivo que atendia ao pedido foi aceito."""
    request = db.get_one(ChangeRequest, request_id)
    request.status = "done"
    db.flush()
