"""Toda tabela com organization_id precisa de RLS e política (SEC-02).

sessions é a exceção de SEC-01: é consultada antes de haver empresa ativa. Ela existe de
verdade, sem política, então o primeiro teste também prova a exceção.
"""

from sqlalchemy import Connection, Engine, text

EXEMPT = ["sessions"]

MISSING = text(
    """
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and exists (
        select 1 from pg_attribute a
        where a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped
      )
      and c.relname <> all(:exempt)
      and (not c.relrowsecurity
           or not exists (select 1 from pg_policy p where p.polrelid = c.oid))
    order by c.relname
    """
)


def tables_without_isolation(connection: Connection) -> list[str]:
    return list(connection.execute(MISSING, {"exempt": EXEMPT}).scalars())


def test_no_table_is_left_without_isolation(app_engine: Engine) -> None:
    with app_engine.connect() as connection:
        assert tables_without_isolation(connection) == []


def test_the_check_catches_unprotected_tables(owner_engine: Engine) -> None:
    with owner_engine.connect() as connection:
        transaction = connection.begin()
        try:
            for statement in (
                "create table probe_no_rls (organization_id uuid)",
                "create table probe_no_policy (organization_id uuid)",
                "alter table probe_no_policy enable row level security",
                "create table probe_ok (organization_id uuid)",
                "alter table probe_ok enable row level security",
                "create policy probe_ok_isolation on probe_ok "
                "using (organization_id = current_org_id())",
                "create table probe_global (id int)",
            ):
                connection.execute(text(statement))

            assert tables_without_isolation(connection) == ["probe_no_policy", "probe_no_rls"]
        finally:
            transaction.rollback()
