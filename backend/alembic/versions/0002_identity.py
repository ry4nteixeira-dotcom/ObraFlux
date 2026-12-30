"""Identidade, convites e auditoria (docs/DATABASE.md, seções 5, 8 e 9).

Revision ID: 0002
Revises: 0001
"""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

TABLES = (
    """
    create table organizations (
      id          uuid primary key default gen_random_uuid(),
      name        text not null check (length(trim(name)) between 2 and 120),
      document    text check (length(document) <= 20),
      phone       text check (length(phone) <= 30),
      email       text check (length(email) <= 254),
      timezone    text not null default 'America/Sao_Paulo',
      cash_opening_balance  numeric(14,2),
      cash_opening_date     date,
      created_at  timestamptz not null default now(),
      updated_at  timestamptz not null default now(),
      check ((cash_opening_balance is null) = (cash_opening_date is null))
    )
    """,
    """
    create table users (
      id                 uuid primary key default gen_random_uuid(),
      email              text not null check (length(email) <= 254),
      name               text not null check (length(name) <= 160),
      password_hash      text not null,
      email_verified_at  timestamptz,
      created_at         timestamptz not null default now(),
      updated_at         timestamptz not null default now()
    )
    """,
    "create unique index users_email_uq on users (lower(email))",
    """
    create table memberships (
      id               uuid primary key default gen_random_uuid(),
      organization_id  uuid not null references organizations(id),
      user_id          uuid not null references users(id),
      role             text not null check (role in ('owner','admin','manager','field')),
      disabled_at      timestamptz,
      created_at       timestamptz not null default now(),
      unique (organization_id, user_id),
      unique (organization_id, id)
    )
    """,
    "create index memberships_user_idx on memberships (user_id)",
    "create unique index memberships_one_owner_uq on memberships (organization_id) "
    "where role = 'owner' and disabled_at is null",
    """
    create table sessions (
      id               uuid primary key default gen_random_uuid(),
      token_hash       bytea not null unique,
      user_id          uuid not null references users(id) on delete cascade,
      organization_id  uuid references organizations(id),
      created_at       timestamptz not null default now(),
      last_seen_at     timestamptz not null default now(),
      expires_at       timestamptz not null
    )
    """,
    "create index sessions_user_idx on sessions (user_id)",
    """
    create table user_tokens (
      token_hash  bytea primary key,
      user_id     uuid not null references users(id) on delete cascade,
      purpose     text not null check (purpose in ('verify_email','reset_password')),
      expires_at  timestamptz not null,
      used_at     timestamptz
    )
    """,
    """
    create table auth_throttle (
      key_hash      bytea not null,
      window_start  timestamptz not null,
      attempts      integer not null default 1,
      primary key (key_hash, window_start)
    )
    """,
    """
    create table invitations (
      id               uuid primary key default gen_random_uuid(),
      organization_id  uuid not null references organizations(id),
      email            text not null check (length(email) <= 254),
      role             text not null check (role in ('admin','manager','field')),
      token_hash       bytea not null unique,
      invited_by       uuid not null references users(id),
      expires_at       timestamptz not null,
      accepted_at      timestamptz,
      revoked_at       timestamptz,
      created_at       timestamptz not null default now()
    )
    """,
    "create unique index invitations_pending_uq on invitations (organization_id, lower(email)) "
    "where accepted_at is null and revoked_at is null",
    """
    create table org_counters (
      organization_id  uuid not null references organizations(id),
      kind             text not null check (kind in ('budget','project')),
      last_value       integer not null default 0,
      primary key (organization_id, kind)
    )
    """,
    """
    create table audit_log (
      id               bigint generated always as identity primary key,
      organization_id  uuid not null references organizations(id),
      actor_user_id    uuid references users(id),
      action           text not null,
      entity_type      text not null,
      entity_id        uuid not null,
      details          jsonb not null default '{}',
      created_at       timestamptz not null default now()
    )
    """,
    "create index audit_entity_idx on audit_log (organization_id, entity_type, entity_id)",
)

ISOLATION = (
    *(
        statement
        for table in ("invitations", "org_counters", "audit_log")
        for statement in (
            f"alter table {table} enable row level security",
            f"create policy tenant_isolation on {table} "
            "using (organization_id = current_org_id()) "
            "with check (organization_id = current_org_id())",
        )
    ),
    # a pessoa enxerga as próprias participações para escolher a empresa ativa
    "alter table memberships enable row level security",
    "create policy membership_read on memberships for select "
    "using (organization_id = current_org_id() or user_id = current_user_id())",
    "create policy membership_insert on memberships for insert "
    "with check (organization_id = current_org_id())",
    "create policy membership_update on memberships for update "
    "using (organization_id = current_org_id()) with check (organization_id = current_org_id())",
    "alter table organizations enable row level security",
    """
    create policy organization_read on organizations for select
      using (id = current_org_id() or exists (
        select 1 from memberships m
        where m.organization_id = organizations.id
          and m.user_id = current_user_id() and m.disabled_at is null))
    """,
    "create policy organization_insert on organizations for insert "
    "with check (id = current_org_id())",
    "create policy organization_update on organizations for update "
    "using (id = current_org_id()) with check (id = current_org_id())",
    # o link do convite chega sem empresa: esta função só traduz o token em identificadores
    """
    create function resolve_invitation_token(p_hash bytea)
      returns table (organization_id uuid, invitation_id uuid)
      language sql stable security definer set search_path = pg_catalog, public
      as $$ select i.organization_id, i.id from public.invitations i
            where i.token_hash = p_hash and i.accepted_at is null
              and i.revoked_at is null and i.expires_at > now() $$
    """,
    "revoke all on function resolve_invitation_token(bytea) from public",
    "grant execute on function resolve_invitation_token(bytea) to obraflux_app",
    # privilégio mínimo: DELETE só onde a regra de negócio permite apagar
    "grant select, insert, update on organizations, users, memberships, invitations, "
    "org_counters to obraflux_app",
    "grant select, insert, update, delete on sessions, user_tokens, auth_throttle to obraflux_app",
    "grant select, insert on audit_log to obraflux_app",
)


def upgrade() -> None:
    for statement in (*TABLES, *ISOLATION):
        op.execute(statement)


def downgrade() -> None:
    op.execute("drop function resolve_invitation_token(bytea)")
    for table in (
        "audit_log",
        "org_counters",
        "invitations",
        "auth_throttle",
        "user_tokens",
        "sessions",
        "memberships",
        "users",
        "organizations",
    ):
        op.execute(f"drop table {table}")
