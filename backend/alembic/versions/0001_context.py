"""Contexto da requisição para o RLS (docs/DATABASE.md, seção 4).

Revision ID: 0001
Revises:
"""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        create function current_org_id() returns uuid language sql stable
          as $$ select nullif(current_setting('app.org_id', true), '')::uuid $$
        """
    )
    op.execute(
        """
        create function current_user_id() returns uuid language sql stable
          as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$
        """
    )


def downgrade() -> None:
    op.execute("drop function current_user_id()")
    op.execute("drop function current_org_id()")
