"""A API não pode subir com um papel que escapa do RLS (SEC-03)."""

import secrets
from collections.abc import Iterator

import pytest
from psycopg import sql
from sqlalchemy import Engine, create_engine
from sqlalchemy.engine import URL

from app.core.db import UnsafeDatabaseRole, check_role


@pytest.fixture(scope="module")
def unsafe_roles(owner_engine: Engine, app_url: URL) -> Iterator[dict[str, Engine]]:
    """Cria papéis descartáveis com cada defeito e uma tabela com dono próprio."""
    suffix = secrets.token_hex(4)
    password = secrets.token_hex(16)
    names = {
        kind: f"guard_{kind}_{suffix}"
        for kind in ("super", "bypass", "owner", "member", "member_bypass")
    }
    table = sql.Identifier(f"guard_table_{suffix}")

    def run(statement: sql.Composed) -> None:
        with owner_engine.begin() as connection:
            driver = connection.connection.driver_connection
            assert driver
            driver.execute(statement)

    attributes = {"super": "superuser", "bypass": "bypassrls"}
    for kind, name in names.items():
        run(
            sql.SQL("create role {} login {} password {}").format(
                sql.Identifier(name), sql.SQL(attributes.get(kind, "")), sql.Literal(password)
            )
        )
    run(sql.SQL("create table {} (id int)").format(table))
    run(sql.SQL("alter table {} owner to {}").format(table, sql.Identifier(names["owner"])))
    for member, group in (("member", "owner"), ("member_bypass", "bypass")):
        run(
            sql.SQL("grant {} to {}").format(
                sql.Identifier(names[group]), sql.Identifier(names[member])
            )
        )
    engines = {
        kind: create_engine(app_url.set(username=name, password=password))
        for kind, name in names.items()
    }
    try:
        yield engines
    finally:
        for engine in engines.values():
            engine.dispose()
        run(sql.SQL("drop table {}").format(table))
        for name in names.values():
            run(sql.SQL("drop role {}").format(sql.Identifier(name)))


def test_application_role_is_accepted(app_engine: Engine) -> None:
    check_role(app_engine)


@pytest.mark.parametrize(
    ("kind", "reason"),
    [
        ("super", "superusuário"),
        ("bypass", "BYPASSRLS"),
        ("owner", "dono de tabela"),
        ("member", "dono de tabela"),
        ("member_bypass", "BYPASSRLS"),
    ],
)
def test_unsafe_role_is_refused(unsafe_roles: dict[str, Engine], kind: str, reason: str) -> None:
    with pytest.raises(UnsafeDatabaseRole, match=reason):
        check_role(unsafe_roles[kind])


def test_database_owner_is_refused(owner_engine: Engine) -> None:
    with pytest.raises(UnsafeDatabaseRole):
        check_role(owner_engine)
