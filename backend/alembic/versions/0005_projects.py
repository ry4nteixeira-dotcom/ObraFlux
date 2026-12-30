"""Obras, etapas, acesso de campo e pedidos do cliente (docs/DATABASE.md, seções 6 a 9).

Revision ID: 0005
Revises: 0004
"""

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

TABLES = (
    """
    create table projects (
      id                    uuid primary key default gen_random_uuid(),
      organization_id       uuid not null references organizations(id),
      number                integer not null,
      client_id             uuid not null,
      name                  text not null check (length(trim(name)) between 2 and 160),
      address               text check (length(address) <= 300),
      status                text not null default 'planned'
                            check (status in ('planned','active','paused','completed','canceled')),
      base_contract_amount  numeric(14,2) not null default 0 check (base_contract_amount >= 0),
      starts_on             date,
      due_on                date,
      completed_on          date,
      created_at            timestamptz not null default now(),
      updated_at            timestamptz not null default now(),
      unique (organization_id, id),
      unique (organization_id, id, client_id),
      unique (organization_id, number),
      foreign key (organization_id, client_id) references clients (organization_id, id),
      check (due_on is null or starts_on is null or due_on >= starts_on),
      check ((status = 'completed') = (completed_on is not null))
    )
    """,
    "create index projects_status_idx on projects (organization_id, status)",
    "create index projects_client_idx on projects (organization_id, client_id)",
    """
    create table project_stages (
      id               uuid primary key default gen_random_uuid(),
      organization_id  uuid not null references organizations(id),
      project_id       uuid not null,
      budget_stage_id  uuid,
      position         integer not null check (position >= 0),
      name             text not null check (length(name) <= 160),
      planned_cost     numeric(14,2) not null default 0 check (planned_cost >= 0),
      progress         integer not null default 0 check (progress between 0 and 100),
      progress_updated_at timestamptz,
      starts_on        date,
      due_on           date,
      updated_at       timestamptz not null default now(),
      unique (organization_id, id),
      unique (organization_id, project_id, id),
      unique (organization_id, budget_stage_id),
      unique (project_id, position) deferrable initially deferred,
      foreign key (organization_id, project_id) references projects (organization_id, id),
      foreign key (organization_id, budget_stage_id)
        references budget_stages (organization_id, id)
    )
    """,
    """
    create table project_members (
      organization_id  uuid not null references organizations(id),
      project_id       uuid not null,
      membership_id    uuid not null,
      primary key (project_id, membership_id),
      foreign key (organization_id, project_id) references projects (organization_id, id),
      foreign key (organization_id, membership_id) references memberships (organization_id, id)
    )
    """,
    "create index project_members_person_idx on project_members (organization_id, membership_id)",
    """
    create table change_requests (
      id               uuid primary key default gen_random_uuid(),
      organization_id  uuid not null references organizations(id),
      project_id       uuid not null,
      description      text not null check (length(trim(description)) between 2 and 2000),
      requested_on     date not null,
      status           text not null default 'open' check (status in ('open','declined','done')),
      created_by       uuid not null references users(id),
      created_at       timestamptz not null default now(),
      unique (organization_id, id),
      unique (organization_id, project_id, id),
      foreign key (organization_id, project_id) references projects (organization_id, id)
    )
    """,
    # o aditivo é um orçamento ligado à obra; a supressão é um aditivo que reduz (RN-45)
    """
    alter table budgets
      add column project_id uuid,
      add column is_addendum boolean not null default false,
      add column is_deduction boolean not null default false,
      add column change_request_id uuid,
      add foreign key (organization_id, project_id, client_id)
        references projects (organization_id, id, client_id),
      add foreign key (organization_id, project_id, change_request_id)
        references change_requests (organization_id, project_id, id),
      add check (not is_addendum or project_id is not null),
      add check (not is_deduction or is_addendum),
      add check (change_request_id is null or is_addendum)
    """,
    "create index budgets_project_idx on budgets (organization_id, project_id)",
    """
    alter table budget_stages
      add column target_stage_id uuid,
      add foreign key (organization_id, target_stage_id)
        references project_stages (organization_id, id)
    """,
)

NAMES = ("projects", "project_stages", "project_members", "change_requests")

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
    "grant delete on project_stages, project_members to obraflux_app",
)


def upgrade() -> None:
    for statement in (*TABLES, *ISOLATION):
        op.execute(statement)


def downgrade() -> None:
    op.execute("alter table budget_stages drop column target_stage_id")
    op.execute(
        "alter table budgets drop column change_request_id, drop column is_deduction, "
        "drop column is_addendum, drop column project_id"
    )
    for table in reversed(NAMES):
        op.execute(f"drop table {table}")
