"""Rotas de obra (docs/API.md). O campo usa as mesmas de leitura, com esquemas sem valores."""

from uuid import UUID

from fastapi import APIRouter

from app.core.auth import Anyone, Db, Office, Pages
from app.core.schemas import Search
from app.modules.projects import service
from app.modules.projects.schemas import (
    ChangeRequestChange,
    ChangeRequestIn,
    ChangeRequestOut,
    ChangeRequestsOut,
    FieldMembersOut,
    FieldProjectOut,
    FieldProjectsOut,
    MembersIn,
    NewProjectIn,
    ProgressIn,
    ProjectChange,
    ProjectOut,
    ProjectsOut,
    StagesIn,
    StatusFilter,
    StatusIn,
)

router = APIRouter(prefix="/api/v1")


@router.get("/projects")
def list_projects(
    actor: Anyone,
    db: Db,
    pages: Pages,
    status: StatusFilter | None = None,
    client_id: UUID | None = None,
    search: Search = "",
) -> ProjectsOut | FieldProjectsOut:
    return service.projects(db, actor, status, client_id, search, pages)


@router.post("/projects", status_code=201)
def create_project(data: NewProjectIn, actor: Office, db: Db) -> ProjectOut | FieldProjectOut:
    return service.create(db, actor, data)


@router.get("/projects/{project_id}")
def read_project(project_id: UUID, actor: Anyone, db: Db) -> ProjectOut | FieldProjectOut:
    return service.read(db, actor, project_id)


@router.patch("/projects/{project_id}")
def change_project(
    project_id: UUID, data: ProjectChange, actor: Office, db: Db
) -> ProjectOut | FieldProjectOut:
    return service.update(db, actor, project_id, data)


@router.post("/projects/{project_id}/status")
def change_status(
    project_id: UUID, data: StatusIn, actor: Office, db: Db
) -> ProjectOut | FieldProjectOut:
    return service.change_status(db, actor, project_id, data.status)


@router.put("/projects/{project_id}/stages")
def save_stages(
    project_id: UUID, data: StagesIn, actor: Office, db: Db
) -> ProjectOut | FieldProjectOut:
    return service.save_stages(db, actor, project_id, data.stages)


@router.patch("/projects/{project_id}/stages/{stage_id}/progress")
def set_progress(
    project_id: UUID, stage_id: UUID, data: ProgressIn, actor: Anyone, db: Db
) -> ProjectOut | FieldProjectOut:
    return service.set_progress(db, actor, project_id, stage_id, data.progress)


@router.get("/projects/{project_id}/members")
def list_field_access(project_id: UUID, actor: Office, db: Db) -> FieldMembersOut:
    return service.members(db, actor, project_id)


@router.put("/projects/{project_id}/members")
def set_field_access(project_id: UUID, data: MembersIn, actor: Office, db: Db) -> FieldMembersOut:
    return service.set_members(db, actor, project_id, data.membership_ids)


@router.get("/projects/{project_id}/change-requests")
def list_requests(project_id: UUID, actor: Office, db: Db) -> ChangeRequestsOut:
    return service.requests(db, actor, project_id)


@router.post("/projects/{project_id}/change-requests", status_code=201)
def add_request(project_id: UUID, data: ChangeRequestIn, actor: Office, db: Db) -> ChangeRequestOut:
    return service.add_request(db, actor, project_id, data)


@router.patch("/change-requests/{request_id}")
def answer_request(
    request_id: UUID, data: ChangeRequestChange, actor: Office, db: Db
) -> ChangeRequestOut:
    return service.answer_request(db, actor, request_id, data.status)
