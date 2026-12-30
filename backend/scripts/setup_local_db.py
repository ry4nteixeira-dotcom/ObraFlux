"""Monta os bancos locais de desenvolvimento e de teste (RNF-09).

Uso, na pasta backend:
    uv run --env-file ../.env python -m scripts.setup_local_db

Lê DATABASE_URL (papel obraflux_app) e MIGRATION_DATABASE_URL (dono). O banco de
teste tem o mesmo nome com o sufixo _test. Só aceita PostgreSQL no próprio computador.
"""

import os
import sys
from pathlib import Path

import psycopg
from alembic import command
from alembic.config import Config
from psycopg import sql
from sqlalchemy.engine import URL

from app.core.db import sqlalchemy_url

BACKEND = Path(__file__).resolve().parents[1]
APP_ROLE = "obraflux_app"
LOCAL_HOSTS = {None, "", "localhost", "127.0.0.1", "::1"}
PASSWORD_MARK = ":'app_password'"


def as_test_database(url: URL) -> URL:
    return url.set(database=f"{url.database}_test")


def check_urls(app_url: URL, owner_url: URL) -> None:
    if app_url.host not in LOCAL_HOSTS or owner_url.host not in LOCAL_HOSTS:
        sys.exit("Este script só mexe em banco local. Confira o endereço nas duas URLs.")
    if app_url.username != APP_ROLE:
        sys.exit(f"DATABASE_URL precisa usar o papel {APP_ROLE}.")
    if not app_url.password:
        sys.exit("DATABASE_URL precisa ter a senha do papel da aplicação.")
    if (app_url.database, app_url.port) != (owner_url.database, owner_url.port):
        sys.exit("As duas URLs precisam apontar para o mesmo banco e a mesma porta.")


def libpq(url: URL) -> str:
    return url.set(drivername="postgresql").render_as_string(hide_password=False)


def _create_database(owner_url: URL) -> None:
    """Cria o banco em UTF8, seja qual for o padrão do servidor."""
    assert owner_url.database
    # client_encoding: em um servidor SQL_ASCII o texto chegaria como bytes
    admin = libpq(owner_url.set(database="postgres"))
    with psycopg.connect(admin, autocommit=True, client_encoding="utf8") as conn:
        found = conn.execute(
            "select pg_encoding_to_char(encoding) from pg_database where datname = %s",
            [owner_url.database],
        ).fetchone()
        if not found:
            conn.execute(
                sql.SQL("create database {} encoding 'UTF8' template template0").format(
                    sql.Identifier(owner_url.database)
                )
            )
        elif found[0] != "UTF8":
            sys.exit(
                f"O banco {owner_url.database} está em {found[0]} e precisa ser UTF8. "
                "Apague-o e rode este script de novo."
            )


def _create_role(owner_url: URL, password: str) -> None:
    script = (BACKEND / "scripts" / "create_app_role.sql").read_text(encoding="utf-8")
    with psycopg.connect(libpq(owner_url), autocommit=True) as conn:
        literal = sql.Literal(password).as_string(conn)
        conn.execute(script.replace(PASSWORD_MARK, literal).encode())


def _migrate(owner_url: URL) -> None:
    os.environ["MIGRATION_DATABASE_URL"] = owner_url.render_as_string(hide_password=False)
    command.upgrade(Config(str(BACKEND / "alembic.ini")), "head")


def main() -> None:
    try:
        app_url = sqlalchemy_url(os.environ["DATABASE_URL"])
        owner_url = sqlalchemy_url(os.environ["MIGRATION_DATABASE_URL"])
    except KeyError as missing:
        sys.exit(f"Variável ausente: {missing.args[0]}. Veja .env.example.")
    check_urls(app_url, owner_url)
    assert app_url.password
    for owner in (owner_url, as_test_database(owner_url)):
        _create_database(owner)
        _create_role(owner, str(app_url.password))
        _migrate(owner)
        print(f"Banco pronto: {owner.database}")


if __name__ == "__main__":
    main()
