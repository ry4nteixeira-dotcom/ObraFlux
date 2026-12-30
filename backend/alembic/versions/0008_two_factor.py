"""Segunda etapa na entrada (SEC-28). Só acrescenta colunas e uma tabela.

Revision ID: 0008
Revises: 0007
"""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

STATEMENTS = (
    "alter table users add column totp_nonce bytea, "
    "add column totp_enabled_at timestamptz, add column totp_last_step bigint, "
    "add constraint users_totp_check check (totp_enabled_at is null or totp_nonce is not null)",
    """
    create table user_recovery_codes (
      code_hash  bytea primary key,
      user_id    uuid not null references users(id) on delete cascade,
      used_at    timestamptz
    )
    """,
    "create index user_recovery_codes_user_idx on user_recovery_codes (user_id)",
    "grant select, insert, update, delete on user_recovery_codes to obraflux_app",
)


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    op.execute("drop table user_recovery_codes")
    op.execute(
        "alter table users drop constraint users_totp_check, drop column totp_nonce, "
        "drop column totp_enabled_at, drop column totp_last_step"
    )
