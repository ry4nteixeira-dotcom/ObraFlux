"""Profissionais, equipe da obra e diárias (docs/DATABASE.md, seções 8 e 9).

Revision ID: 0007
Revises: 0006
"""

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

TABLES = (
    """
    create table workers (
      id               uuid primary key default gen_random_uuid(),
      organization_id  uuid not null references organizations(id),
      name             text not null check (length(trim(name)) between 2 and 160),
      trade            text check (length(trade) <= 60),
      phone            text check (length(phone) <= 30),
      daily_rate       numeric(14,2) not null check (daily_rate >= 0),
      archived_at      timestamptz,
      created_at       timestamptz not null default now(),
      updated_at       timestamptz not null default now(),
      unique (organization_id, id)
    )
    """,
    """
    create table project_workers (
      organization_id  uuid not null references organizations(id),
      project_id       uuid not null,
      worker_id        uuid not null,
      role_note        text check (length(role_note) <= 200),
      starts_on        date,
      ends_on          date,
      primary key (project_id, worker_id),
      foreign key (organization_id, project_id) references projects (organization_id, id),
      foreign key (organization_id, worker_id) references workers (organization_id, id),
      check (ends_on is null or starts_on is null or ends_on >= starts_on)
    )
    """,
    """
    create table work_logs (
      id                uuid primary key default gen_random_uuid(),
      organization_id   uuid not null references organizations(id),
      worker_id         uuid not null,
      project_id        uuid not null,
      stage_id          uuid,
      work_date         date not null,
      day_fraction      numeric(3,2) not null check (day_fraction in (0.5, 1, 1.5)),
      rate_snapshot     numeric(14,2) not null check (rate_snapshot >= 0),
      amount            numeric(14,2) not null
                        generated always as (round(day_fraction * rate_snapshot, 2)) stored,
      finance_entry_id  uuid,
      created_by        uuid not null references users(id),
      created_at        timestamptz not null default now(),
      unique (organization_id, id),
      unique nulls not distinct
        (organization_id, worker_id, project_id, work_date, stage_id),
      foreign key (organization_id, worker_id) references workers (organization_id, id),
      foreign key (organization_id, project_id) references projects (organization_id, id),
      foreign key (organization_id, project_id, stage_id)
        references project_stages (organization_id, project_id, id),
      foreign key (organization_id, finance_entry_id)
        references finance_entries (organization_id, id)
    )
    """,
    "create index work_logs_project_idx on work_logs (organization_id, project_id, work_date)",
    """
    create index work_logs_open_idx on work_logs (organization_id, work_date)
      where finance_entry_id is null
    """,
    # diárias de um fechamento, para saber quais voltam quando ele é cancelado
    "create index work_logs_entry_idx on work_logs (organization_id, finance_entry_id)",
)

NAMES = ("workers", "project_workers", "work_logs")

ISOLATION = (
    *(
        statement
        for table in NAMES
        for statement in (
            f"alter table {table} enable row level security",
            f"create policy tenant_isolation on {table} "
            "using (organization_id = current_org_id()) "
            "with check (organization_id = current_org_id())",
            f"grant select, insert, update on {table} to obraflux_app",
        )
    ),
    "grant delete on project_workers, work_logs to obraflux_app",
)


def upgrade() -> None:
    for statement in (*TABLES, *ISOLATION):
        op.execute(statement)


def downgrade() -> None:
    for table in reversed(NAMES):
        op.execute(f"drop table {table}")
