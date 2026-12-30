"""O link público do orçamento chega sem empresa: esta função só traduz o token (SEC-10).

Revision ID: 0004
Revises: 0003
"""

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        create function resolve_budget_token(p_hash bytea)
          returns table (organization_id uuid, budget_id uuid)
          language sql stable security definer set search_path = pg_catalog, public
          as $$ select b.organization_id, b.id from public.budgets b
                where b.share_token_hash = p_hash $$
        """
    )
    op.execute("revoke all on function resolve_budget_token(bytea) from public")
    op.execute("grant execute on function resolve_budget_token(bytea) to obraflux_app")


def downgrade() -> None:
    op.execute("drop function resolve_budget_token(bytea)")
