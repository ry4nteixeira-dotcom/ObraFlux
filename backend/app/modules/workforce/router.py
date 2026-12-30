"""Rotas de equipe e diárias (docs/API.md). O campo só usa as duas do dia, sem valores."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.core.auth import Anyone, Db, Office, Pages
from app.core.schemas import Day, Search
from app.modules.workforce import service
from app.modules.workforce.schemas import (
    BatchIn,
    ClosingIn,
    ClosingOut,
    CrewIn,
    CrewOut,
    DaySheetOut,
    LogsOut,
    LogStatus,
    PreviewIn,
    PreviewOut,
    WorkerChange,
    WorkerIn,
    WorkerOut,
    WorkersOut,
)

router = APIRouter(prefix="/api/v1")


@router.get("/workers")
def list_workers(
    actor: Office, db: Db, pages: Pages, search: Search = "", archived: bool = False
) -> WorkersOut:
    return service.workers(db, actor, search, archived, pages)


@router.post("/workers", status_code=201)
def create_worker(data: WorkerIn, actor: Office, db: Db) -> WorkerOut:
    return service.create_worker(db, actor, data)


@router.get("/workers/{worker_id}")
def read_worker(worker_id: UUID, actor: Office, db: Db) -> WorkerOut:
    return service.read_worker(db, actor, worker_id)


@router.patch("/workers/{worker_id}")
def change_worker(worker_id: UUID, data: WorkerChange, actor: Office, db: Db) -> WorkerOut:
    return service.update_worker(db, actor, worker_id, data)


@router.post("/workers/{worker_id}/archive")
def archive_worker(worker_id: UUID, actor: Office, db: Db) -> WorkerOut:
    return service.archive_worker(db, actor, worker_id, archived=True)


@router.post("/workers/{worker_id}/unarchive")
def unarchive_worker(worker_id: UUID, actor: Office, db: Db) -> WorkerOut:
    return service.archive_worker(db, actor, worker_id, archived=False)


@router.get("/projects/{project_id}/workers")
def read_crew(project_id: UUID, actor: Office, db: Db) -> CrewOut:
    return service.crew(db, actor, project_id)


@router.put("/projects/{project_id}/workers")
def set_crew(project_id: UUID, data: CrewIn, actor: Office, db: Db) -> CrewOut:
    return service.set_crew(db, actor, project_id, data.workers)


@router.get("/work-logs")
def list_logs(
    actor: Office,
    db: Db,
    pages: Pages,
    project_id: UUID | None = None,
    worker_id: UUID | None = None,
    status: LogStatus | None = None,
    date_from: Day | None = None,
    date_to: Day | None = None,
) -> LogsOut:
    return service.logs(db, actor, project_id, worker_id, status, date_from, date_to, pages)


@router.get("/work-logs/day")
def read_day(
    actor: Anyone, db: Db, project_id: UUID, day: Annotated[Day, Query(alias="date")]
) -> DaySheetOut:
    return service.day_sheet(db, actor, project_id, day)


@router.post("/work-logs/batch")
def record_day(data: BatchIn, actor: Anyone, db: Db) -> DaySheetOut:
    return service.record_day(db, actor, data)


@router.post("/work-logs/closing/preview")
def preview_closing(data: PreviewIn, actor: Office, db: Db) -> PreviewOut:
    return service.preview(db, actor, data)


@router.post("/work-logs/closing", status_code=201)
def close_logs(data: ClosingIn, actor: Office, db: Db) -> ClosingOut:
    return service.close(db, actor, data)
