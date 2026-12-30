"""Clientes e orçamentos (docs/DATABASE.md, seções 6, 7 e 9).

As colunas que dependem de obra entram na 0005, junto com as tabelas de obra.

Revision ID: 0003
Revises: 0002
"""

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

TABLES = (
    """
    create table clients (
      id               uuid primary key default gen_random_uuid(),
      organization_id  uuid not null references organizations(id),
      name             text not null check (length(trim(name)) between 2 and 160),
      document         text check (length(document) <= 20),
      email            text check (length(email) <= 254),
      phone            text check (length(phone) <= 30),
      address          text check (length(address) <= 300),
      notes            text check (length(notes) <= 2000),
      archived_at      timestamptz,
      created_at       timestamptz not null default now(),
      updated_at       timestamptz not null default now(),
      unique (organization_id, id)
    )
    """,
    "create index clients_name_idx on clients (organization_id, lower(name))",
    """
    create table budgets (
      id                 uuid primary key default gen_random_uuid(),
      organization_id    uuid not null references organizations(id),
      number             integer not null,
      revision           integer not null default 1 check (revision >= 1),
      client_id          uuid not null,
      title              text not null check (length(trim(title)) between 2 and 160),
      status             text not null default 'draft'
                         check (status in ('draft','sent','approved','rejected','superseded')),
      markup_percent     numeric(6,2) not null default 0
                         check (markup_percent between 0 and 999.99),
      discount_amount    numeric(14,2) not null default 0 check (discount_amount >= 0),
      cost_total         numeric(14,2) not null default 0 check (cost_total >= 0),
      price_total        numeric(14,2) not null default 0 check (price_total >= 0),
      valid_until        date,
      terms              text check (length(terms) <= 5000),
      share_nonce        bytea,
      share_token_hash   bytea unique,
      sent_at            timestamptz,
      sent_by            uuid references users(id),
      email_sent_at      timestamptz,
      decision_notified_at timestamptz,
      decided_at         timestamptz,
      decided_by_name    text check (length(decided_by_name) <= 160),
      decided_via        text check (decided_via in ('public_link','internal')),
      decision_note      text check (length(decision_note) <= 1000),
      lock_version       integer not null default 1,
      created_by         uuid not null references users(id),
      updated_by         uuid not null references users(id),
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now(),
      unique (organization_id, id),
      unique (organization_id, number, revision),
      foreign key (organization_id, client_id) references clients (organization_id, id),
      check (status = 'draft' or (sent_at is not null and sent_by is not null)),
      check (status not in ('approved','rejected')
             or (decided_at is not null and decided_by_name is not null
                 and decided_via is not null))
    )
    """,
    "create unique index budgets_one_approved_uq on budgets (organization_id, number) "
    "where status = 'approved'",
    "create unique index budgets_one_open_uq on budgets (organization_id, number) "
    "where status in ('draft','sent')",
    "create index budgets_client_idx on budgets (organization_id, client_id)",
    """
    create table budget_stages (
      id               uuid primary key default gen_random_uuid(),
      organization_id  uuid not null references organizations(id),
      budget_id        uuid not null,
      position         integer not null check (position >= 0),
      name             text not null check (length(name) <= 160),
      unique (organization_id, id),
      unique (budget_id, position) deferrable initially deferred,
      foreign key (organization_id, budget_id)
        references budgets (organization_id, id) on delete cascade
    )
    """,
    """
    create table budget_items (
      id               uuid primary key default gen_random_uuid(),
      organization_id  uuid not null references organizations(id),
      stage_id         uuid not null,
      position         integer not null check (position >= 0),
      category         text not null
                       check (category in ('material','labor','equipment','subcontract','other')),
      description      text not null check (length(description) <= 300),
      unit             text not null check (length(unit) <= 10),
      quantity         numeric(14,4) not null check (quantity > 0),
      unit_cost        numeric(14,2) not null check (unit_cost >= 0),
      line_cost        numeric(14,2) not null check (line_cost >= 0),
      line_price       numeric(14,2) not null check (line_price >= 0),
      unique (organization_id, id),
      unique (stage_id, position) deferrable initially deferred,
      foreign key (organization_id, stage_id)
        references budget_stages (organization_id, id) on delete cascade
    )
    """,
    "create index budget_items_stage_idx on budget_items (organization_id, stage_id)",
)

NAMES = ("clients", "budgets", "budget_stages", "budget_items")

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
    # cliente só se arquiva; orçamento só se exclui enquanto é o primeiro rascunho (RN-07)
    "grant delete on budgets, budget_stages, budget_items to obraflux_app",
)


def upgrade() -> None:
    for statement in (*TABLES, *ISOLATION):
        op.execute(statement)


def downgrade() -> None:
    for table in reversed(NAMES):
        op.execute(f"drop table {table}")
