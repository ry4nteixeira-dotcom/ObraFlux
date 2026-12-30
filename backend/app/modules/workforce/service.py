"""Profissionais, o registro do dia e o fechamento (RF-17 a RF-19, RF-29)."""

from collections import defaultdict
from collections.abc import Collection, Iterable, Sequence
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from hashlib import sha256
from uuid import UUID, uuid4

from sqlalchemy import case, delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.auth import Paging
from app.core.errors import AppError, field_error
from app.core.money import ZERO, check_amount
from app.core.search import contains
from app.modules.audit import service as audit
from app.modules.finance import service as finance
from app.modules.finance.service import ClosingBill
from app.modules.identity.service import Actor
from app.modules.projects import service as projects
from app.modules.reports import service as reports
from app.modules.workforce.models import ProjectWorker, Worker, WorkLog
from app.modules.workforce.schemas import (
    MAX_CLOSING,
    BatchIn,
    ClosingGroup,
    ClosingIn,
    ClosingOut,
    CrewMemberIn,
    CrewMemberOut,
    CrewOut,
    DayLog,
    DaySheetOut,
    DayWorker,
    LogOut,
    LogsOut,
    LogStatus,
    PreviewIn,
    PreviewOut,
    Ref,
    WorkerChange,
    WorkerIn,
    WorkerOut,
    WorkersOut,
)

DAY_LIMIT = Decimal("1.5")  # por profissional, obra e dia (RN-20)
FIELD_DAYS_BACK = 7
NONE = Decimal(0)


# profissionais


def _worker_out(worker: Worker) -> WorkerOut:
    return WorkerOut(
        id=worker.id,
        name=worker.name,
        trade=worker.trade,
        phone=worker.phone,
        daily_rate=worker.daily_rate,
        archived=worker.archived_at is not None,
    )


def _worker(db: Session, company: UUID, worker_id: UUID) -> Worker:
    found = db.scalar(
        select(Worker).where(Worker.id == worker_id, Worker.organization_id == company)
    )
    if found is None:
        raise AppError(404, "not_found")
    return found


def create_worker(db: Session, actor: Actor, data: WorkerIn) -> WorkerOut:
    worker = Worker(
        id=data.id or uuid4(),
        organization_id=actor.company,
        name=data.name,
        trade=data.trade or None,
        phone=data.phone or None,
        daily_rate=data.daily_rate,
    )
    db.add(worker)
    db.flush()
    return _worker_out(worker)


def read_worker(db: Session, actor: Actor, worker_id: UUID) -> WorkerOut:
    return _worker_out(_worker(db, actor.company, worker_id))


def update_worker(db: Session, actor: Actor, worker_id: UUID, data: WorkerChange) -> WorkerOut:
    worker = _worker(db, actor.company, worker_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(worker, field, value or None if field in ("trade", "phone") else value)
    worker.updated_at = datetime.now(UTC)
    db.flush()
    return _worker_out(worker)


def archive_worker(db: Session, actor: Actor, worker_id: UUID, archived: bool) -> WorkerOut:
    worker = _worker(db, actor.company, worker_id)
    if archived != (worker.archived_at is not None):
        worker.archived_at = datetime.now(UTC) if archived else None
    db.flush()
    return _worker_out(worker)


def workers(db: Session, actor: Actor, search: str, archived: bool, pages: Paging) -> WorkersOut:
    where = [
        Worker.organization_id == actor.company,
        Worker.archived_at.is_not(None) if archived else Worker.archived_at.is_(None),
    ]
    if search:
        where.append(contains(search, Worker.name, Worker.trade))
    total = db.scalar(select(func.count()).select_from(Worker).where(*where))
    rows = db.scalars(
        select(Worker)
        .where(*where)
        .order_by(func.lower(Worker.name), Worker.id)
        .limit(pages.page_size)
        .offset(pages.offset)
    )
    return WorkersOut(
        items=[_worker_out(row) for row in rows],
        total=total or 0,
        page=pages.page,
        page_size=pages.page_size,
    )


def _refs(db: Session, company: UUID, ids: Collection[UUID]) -> dict[UUID, Ref]:
    rows = db.execute(
        select(Worker.id, Worker.name).where(Worker.organization_id == company, Worker.id.in_(ids))
    )
    return {row.id: Ref(id=row.id, name=row.name) for row in rows}


# equipe da obra


def _crew_out(db: Session, project_id: UUID) -> CrewOut:
    rows = db.execute(
        select(ProjectWorker, Worker.name, Worker.trade)
        .join(
            Worker,
            (Worker.organization_id == ProjectWorker.organization_id)
            & (Worker.id == ProjectWorker.worker_id),
        )
        .where(ProjectWorker.project_id == project_id)
        .order_by(func.lower(Worker.name), Worker.id)
    )
    return CrewOut(
        items=[
            CrewMemberOut(
                worker_id=member.worker_id,
                name=name,
                trade=trade,
                role_note=member.role_note,
                starts_on=member.starts_on,
                ends_on=member.ends_on,
            )
            for member, name, trade in rows
        ]
    )


def crew(db: Session, actor: Actor, project_id: UUID) -> CrewOut:
    return _crew_out(db, projects.visible(db, actor, project_id).id)


def set_crew(db: Session, actor: Actor, project_id: UUID, members: list[CrewMemberIn]) -> CrewOut:
    """Troca a lista inteira. Organiza o registro do dia; não dá acesso ao sistema (RN-35)."""
    project = projects.open_for_change(db, actor, project_id)
    known = _refs(db, actor.company, {member.worker_id for member in members})
    seen: set[UUID] = set()
    for index, member in enumerate(members):
        if member.worker_id not in known:
            raise field_error(f"workers.{index}.worker_id", "unknown_worker")
        if member.worker_id in seen:
            raise field_error(f"workers.{index}.worker_id", "repeated")
        seen.add(member.worker_id)
    db.execute(delete(ProjectWorker).where(ProjectWorker.project_id == project.id))
    db.add_all(
        ProjectWorker(
            organization_id=actor.company,
            project_id=project.id,
            worker_id=member.worker_id,
            role_note=member.role_note or None,
            starts_on=member.starts_on,
            ends_on=member.ends_on,
        )
        for member in members
    )
    db.flush()
    return _crew_out(db, project.id)


# o dia


def _logs_of(db: Session, company: UUID, project_id: UUID, day: date) -> Sequence[WorkLog]:
    return db.scalars(
        select(WorkLog)
        .where(
            WorkLog.organization_id == company,
            WorkLog.project_id == project_id,
            WorkLog.work_date == day,
        )
        .order_by(WorkLog.id)
    ).all()


def _closed(db: Session, company: UUID, logs: Iterable[WorkLog]) -> set[UUID]:
    """Das diárias dadas, as que têm uma conta valendo: essas não mudam mais (RN-21)."""
    entries = {log.finance_entry_id for log in logs if log.finance_entry_id}
    canceled = finance.canceled(db, company, entries) if entries else set()
    return {log.id for log in logs if log.finance_entry_id and log.finance_entry_id not in canceled}


def _reaches(actor: Actor, day: date) -> bool:
    """O campo registra hoje e até uma semana para trás; o escritório, qualquer dia passado."""
    return actor.role != "field" or day >= actor.today - timedelta(days=FIELD_DAYS_BACK)


def day_sheet(db: Session, actor: Actor, project_id: UUID, day: date) -> DaySheetOut:
    """Quem pode ser marcado e o que já está, sem nenhum valor: é a mesma folha para todos."""
    company = actor.company
    project = projects.visible(db, actor, project_id)
    logs = _logs_of(db, company, project.id, day)
    closed = _closed(db, company, logs)
    assigned = (
        select(ProjectWorker)
        .where(
            ProjectWorker.project_id == project.id,
            func.coalesce(ProjectWorker.starts_on, day) <= day,
            func.coalesce(ProjectWorker.ends_on, day) >= day,
        )
        .subquery()
    )
    elsewhere = (
        select(WorkLog.worker_id, func.sum(WorkLog.day_fraction).label("days"))
        .where(
            WorkLog.organization_id == company,
            WorkLog.work_date == day,
            WorkLog.project_id != project.id,
        )
        .group_by(WorkLog.worker_id)
        .subquery()
    )
    rows = db.execute(
        select(
            Worker.id,
            Worker.name,
            Worker.trade,
            assigned.c.role_note,
            assigned.c.worker_id.is_not(None).label("assigned"),
            func.coalesce(elsewhere.c.days, NONE).label("elsewhere"),
        )
        .outerjoin(assigned, assigned.c.worker_id == Worker.id)
        .outerjoin(elsewhere, elsewhere.c.worker_id == Worker.id)
        .where(
            Worker.organization_id == company,
            # quem já saiu da lista continua à vista no dia em que trabalhou
            or_(Worker.archived_at.is_(None), Worker.id.in_({log.worker_id for log in logs})),
        )
        .order_by(
            case((assigned.c.worker_id.is_not(None), 0), else_=1),
            func.lower(Worker.name),
            Worker.id,
        )
    )
    reach = _reaches(actor, day)
    return DaySheetOut(
        project_id=project.id,
        date=day,
        workers=[
            DayWorker(
                id=row.id,
                name=row.name,
                trade=row.trade,
                role_note=row.role_note,
                assigned=row.assigned,
                elsewhere=row.elsewhere,
            )
            for row in rows
        ],
        logs=[
            DayLog(
                worker_id=log.worker_id,
                stage_id=log.stage_id,
                day_fraction=log.day_fraction,
                closed=log.id in closed,
                editable=reach
                and log.id not in closed
                and (actor.role != "field" or log.created_by == actor.user_id),
            )
            for log in logs
        ],
    )


def record_day(db: Session, actor: Actor, data: BatchIn) -> DaySheetOut:
    """O dia num envio só (RF-18): cada linha diz quanto deve ficar, e repetir não duplica."""
    company, day = actor.company, data.work_date
    project = projects.for_work(db, actor, data.project_id)  # travada: soma e limite valem juntos
    if day > actor.today:
        raise field_error("work_date", "future_day")
    if not _reaches(actor, day):
        raise field_error("work_date", "too_old")
    stages = projects.stage_ids(db, company, project.id)
    logs = _logs_of(db, company, project.id, day)
    closed = _closed(db, company, logs)
    current = {(log.worker_id, log.stage_id): log for log in logs}
    crew = {
        worker.id: worker
        for worker in db.scalars(
            select(Worker).where(
                Worker.organization_id == company,
                Worker.id.in_({item.worker_id for item in data.logs}),
            )
        )
    }
    days: dict[UUID, Decimal] = defaultdict(lambda: NONE)
    for log in logs:
        days[log.worker_id] += log.day_fraction
    seen: set[tuple[UUID, UUID | None]] = set()
    touched: dict[UUID, int] = {}
    for index, item in enumerate(data.logs):
        key = (item.worker_id, item.stage_id)
        if key in seen:
            raise field_error(f"logs.{index}.worker_id", "repeated")
        seen.add(key)
        found, fraction = current.get(key), Decimal(item.day_fraction)
        before = found.day_fraction if found else NONE
        if fraction == before:
            continue
        if found is not None:
            if found.id in closed:
                raise AppError(409, "log_closed")
            if actor.role == "field" and found.created_by != actor.user_id:
                raise AppError(403, "log_of_other")
            if fraction == 0:
                db.delete(found)
            else:
                found.day_fraction = fraction
        else:
            worker = crew.get(item.worker_id)
            if worker is None:
                raise field_error(f"logs.{index}.worker_id", "unknown_worker")
            if worker.archived_at:
                raise field_error(f"logs.{index}.worker_id", "worker_archived")
            if item.stage_id and item.stage_id not in stages:
                raise field_error(f"logs.{index}.stage_id", "wrong_stage")
            db.add(
                WorkLog(
                    organization_id=company,
                    worker_id=worker.id,
                    project_id=project.id,
                    stage_id=item.stage_id,
                    work_date=day,
                    day_fraction=fraction,
                    rate_snapshot=worker.daily_rate,
                    created_by=actor.user_id,
                )
            )
        days[item.worker_id] += fraction - before
        touched[item.worker_id] = index
    # só no fim: trocar de etapa no mesmo envio não estoura no meio do caminho
    for worker_id, index in touched.items():
        if days[worker_id] > DAY_LIMIT:
            raise field_error(f"logs.{index}.day_fraction", "day_limit")
    db.flush()
    return day_sheet(db, actor, project.id, day)


# lista


def logs(
    db: Session,
    actor: Actor,
    project_id: UUID | None,
    worker_id: UUID | None,
    status: LogStatus | None,
    date_from: date | None,
    date_to: date | None,
    pages: Paging,
) -> LogsOut:
    company = actor.company
    where = [WorkLog.organization_id == company]
    if project_id:
        where.append(WorkLog.project_id == project_id)
    if worker_id:
        where.append(WorkLog.worker_id == worker_id)
    if status == "open":
        where.append(reports.is_open_log(company))
    elif status == "closed":
        where.append(reports.is_closed_log(company))
    if date_from:
        where.append(WorkLog.work_date >= date_from)
    if date_to:
        where.append(WorkLog.work_date <= date_to)
    total, days, amount = db.execute(
        select(func.count(), func.sum(WorkLog.day_fraction), func.sum(WorkLog.amount)).where(*where)
    ).one()
    found = db.scalars(
        select(WorkLog)
        .where(*where)
        .order_by(WorkLog.work_date.desc(), WorkLog.worker_id, WorkLog.id)
        .limit(pages.page_size)
        .offset(pages.offset)
    ).all()
    closed = _closed(db, company, found)
    people = _refs(db, company, {log.worker_id for log in found})
    works = projects.refs(db, company, {log.project_id for log in found})
    stages = projects.stage_names(db, company, {log.stage_id for log in found if log.stage_id})
    return LogsOut(
        items=[
            LogOut(
                id=log.id,
                worker=people[log.worker_id],
                project=works[log.project_id],
                stage=Ref(id=log.stage_id, name=stages[log.stage_id]) if log.stage_id else None,
                work_date=log.work_date,
                day_fraction=log.day_fraction,
                rate=log.rate_snapshot,
                amount=log.amount,
                closed=log.id in closed,
                entry_id=log.finance_entry_id if log.id in closed else None,
            )
            for log in found
        ],
        total=total,
        page=pages.page,
        page_size=pages.page_size,
        days_total=days or NONE,
        amount_total=amount or ZERO,
    )


# fechamento


def _fingerprint(logs: Iterable[WorkLog]) -> str:
    """Muda se qualquer diária mudar de pessoa, obra, etapa, dia ou valor."""
    lines = sorted(
        f"{log.id}|{log.worker_id}|{log.project_id}|{log.stage_id}|{log.work_date}|{log.amount}"
        for log in logs
    )
    return sha256("\n".join(lines).encode()).hexdigest()


type Group = tuple[UUID, UUID, UUID | None]


def _grouped(logs: Iterable[WorkLog]) -> dict[Group, list[WorkLog]]:
    """Uma conta por profissional, obra e etapa (RN-21)."""
    groups: dict[Group, list[WorkLog]] = defaultdict(list)
    for log in logs:
        groups[log.worker_id, log.project_id, log.stage_id].append(log)
    return groups


def _sum(logs: Iterable[WorkLog]) -> Decimal:
    return sum((log.amount for log in logs), ZERO)


def preview(db: Session, actor: Actor, data: PreviewIn) -> PreviewOut:
    company = actor.company
    where = [
        WorkLog.organization_id == company,
        WorkLog.work_date <= data.until,
        reports.is_open_log(company),
    ]
    if data.project_id:
        where.append(WorkLog.project_id == projects.visible(db, actor, data.project_id).id)
    found = db.scalars(
        select(WorkLog).where(*where).order_by(WorkLog.work_date, WorkLog.id).limit(MAX_CLOSING + 1)
    ).all()
    logs, more = found[:MAX_CLOSING], len(found) > MAX_CLOSING
    people = _refs(db, company, {log.worker_id for log in logs})
    works = projects.refs(db, company, {log.project_id for log in logs})
    stages = projects.stage_names(db, company, {log.stage_id for log in logs if log.stage_id})
    groups = [
        ClosingGroup(
            worker=people[worker_id],
            project=Ref(id=project_id, name=works[project_id].name),
            stage=Ref(id=stage_id, name=stages[stage_id]) if stage_id else None,
            days=sum((log.day_fraction for log in of_group), NONE),
            amount=_sum(of_group),
            work_log_ids=[log.id for log in of_group],
        )
        for (worker_id, project_id, stage_id), of_group in _grouped(logs).items()
    ]
    groups.sort(
        key=lambda group: (
            group.worker.name.casefold(),
            group.project.name.casefold(),
            group.stage.name.casefold() if group.stage else "",
        )
    )
    return PreviewOut(groups=groups, total=_sum(logs), fingerprint=_fingerprint(logs), more=more)


def _text(logs: Sequence[WorkLog]) -> str:
    """ "2,5 diárias, de 01/12/2026 a 05/12/2026"."""
    days = sum((log.day_fraction for log in logs), NONE)
    first, last = min(log.work_date for log in logs), max(log.work_date for log in logs)
    count = f"{days.normalize():f}".replace(".", ",")
    when = f"em {first:%d/%m/%Y}" if first == last else f"de {first:%d/%m/%Y} a {last:%d/%m/%Y}"
    return f"{count} {'diárias' if days > 1 else 'diária'}, {when}"


def close(db: Session, actor: Actor, data: ClosingIn) -> ClosingOut:
    """Fecha exatamente o que a pessoa viu, ou nada (RF-19)."""
    company, ids = actor.company, set(data.work_log_ids)
    mine = (WorkLog.organization_id == company, WorkLog.id.in_(ids))
    # a obra antes das diárias, na mesma ordem do registro do dia: assim um não espera o outro
    projects.hold(db, company, set(db.scalars(select(WorkLog.project_id).where(*mine))))
    logs = db.scalars(select(WorkLog).where(*mine).order_by(WorkLog.id).with_for_update()).all()
    closed = _closed(db, company, logs)
    if len(logs) != len(ids) or closed or _fingerprint(logs) != data.fingerprint:
        raise AppError(409, "closing_changed")
    people = _refs(db, company, {log.worker_id for log in logs})
    groups = _grouped(logs)
    bills = [
        ClosingBill(
            project_id=project_id,
            stage_id=stage_id,
            description=_text(of_group),
            counterparty=people[worker_id].name,
            amount=check_amount(_sum(of_group), "work_log_ids"),
        )
        for (worker_id, project_id, stage_id), of_group in groups.items()
    ]
    entries = finance.add_closing(db, actor, bills, data.due_on)
    for entry_id, of_group in zip(entries, groups.values(), strict=True):
        for log in of_group:
            log.finance_entry_id = entry_id
        audit.record(
            db,
            company,
            actor.user_id,
            "work_logs.closed",
            "finance_entry",
            entry_id,
            {"work_logs": str(len(of_group)), "amount": str(_sum(of_group))},
        )
    db.flush()
    return ClosingOut(entries=len(entries), total=_sum(logs))
