"""Contas a pagar e a receber (docs/DATABASE.md, seções 8 e 9).

Revision ID: 0006
Revises: 0005
"""

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

TABLES = (
    """
    create table finance_entries (
      id                 uuid primary key default gen_random_uuid(),
      organization_id    uuid not null references organizations(id),
      direction          text not null check (direction in ('payable','receivable')),
      origin             text not null default 'manual' check (origin in ('manual','closing')),
      project_id         uuid,
      stage_id           uuid,
      client_id          uuid,
      category           text not null check (category in
                         ('material','labor','equipment','subcontract','tax','overhead',
                          'contract','other')),
      description        text not null check (length(trim(description)) between 2 and 200),
      counterparty       text check (length(counterparty) <= 160),
      amount             numeric(14,2) not null check (amount > 0),
      issued_on          date not null,
      due_on             date not null,
      paid_on            date,
      payment_method     text check (payment_method in
                         ('pix','cash','transfer','card','boleto','other')),
      installment_group  uuid,
      installment_no     integer,
      installment_count  integer,
      canceled_at        timestamptz,
      cancel_reason      text check (length(cancel_reason) <= 500),
      created_by         uuid not null references users(id),
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now(),
      unique (organization_id, id),
      foreign key (organization_id, project_id) references projects (organization_id, id),
      foreign key (organization_id, project_id, stage_id)
        references project_stages (organization_id, project_id, id),
      foreign key (organization_id, client_id) references clients (organization_id, id),
      check (stage_id is null or project_id is not null),
      check (paid_on is null or canceled_at is null),
      check (canceled_at is null or cancel_reason is not null),
      check ((category = 'contract') <= (direction = 'receivable')),
      check (num_nonnulls(installment_group, installment_no, installment_count) in (0, 3)),
      check (installment_no is null or installment_no between 1 and installment_count)
    )
    """,
    """
    create index finance_due_idx on finance_entries (organization_id, direction, due_on)
      where paid_on is null and canceled_at is null
    """,
    """
    create index finance_project_idx on finance_entries (organization_id, project_id, direction)
      where canceled_at is null
    """,
    # o realizado do caixa e a etapa que ainda tem lançamento
    """
    create index finance_paid_idx on finance_entries (organization_id, paid_on)
      where paid_on is not null
    """,
    "create index finance_stage_idx on finance_entries (organization_id, stage_id)",
    "create index finance_group_idx on finance_entries (organization_id, installment_group)",
    # as parcelas já geradas deste orçamento (RN-40)
    "alter table budgets add column installment_group uuid",
)

ISOLATION = (
    "alter table finance_entries enable row level security",
    "create policy tenant_isolation on finance_entries "
    "using (organization_id = current_org_id()) "
    "with check (organization_id = current_org_id())",
    # lançamento nunca é apagado (RN-19)
    "grant select, insert, update on finance_entries to obraflux_app",
)


def upgrade() -> None:
    for statement in (*TABLES, *ISOLATION):
        op.execute(statement)


def downgrade() -> None:
    op.execute("alter table budgets drop column installment_group")
    op.execute("drop table finance_entries")
