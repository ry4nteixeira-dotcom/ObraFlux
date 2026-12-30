"""A conferência que a publicação roda contra o banco de verdade (SEC-02, SEC-03)."""

import os
import secrets
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path

import pytest
from psycopg import sql
from sqlalchemy import Engine, text
from sqlalchemy.engine import URL

import scripts.check_environment as environment

BACKEND = Path(__file__).resolve().parents[2]


def plain(url: URL) -> str:
    """Como vem das variáveis de ambiente: postgresql://, com a senha."""
    return url.set(drivername="postgresql").render_as_string(hide_password=False)


def leftover_tables(owner_engine: Engine) -> int:
    with owner_engine.connect() as connection:
        query = text("select count(*) from pg_tables where tablename like 'env\\_check\\_%'")
        return int(connection.execute(query).scalar_one())


@pytest.fixture(scope="module")
def probes(owner_engine: Engine, app_url: URL) -> Iterator[dict[str, URL]]:
    """Dois papéis com defeito: um escapa do RLS, o outro não tem os tempos máximos."""
    suffix = secrets.token_hex(4)
    password = secrets.token_hex(16)
    attributes = {"bypass": "bypassrls", "untimed": ""}
    names = {kind: f"guard_{kind}_{suffix}" for kind in attributes}

    def run(statement: sql.Composed) -> None:
        with owner_engine.begin() as connection:
            driver = connection.connection.driver_connection
            assert driver
            driver.execute(statement)

    for kind, name in names.items():
        create = sql.SQL("create role {} login {} password {}")
        identifier, literal = sql.Identifier(name), sql.Literal(password)
        run(create.format(identifier, sql.SQL(attributes[kind]), literal))
    try:
        yield {kind: app_url.set(username=name, password=password) for kind, name in names.items()}
    finally:
        for name in names.values():
            run(sql.SQL("drop role {}").format(sql.Identifier(name)))


def test_the_prepared_database_passes_and_keeps_no_table(
    app_url: URL, owner_url: URL, owner_engine: Engine
) -> None:
    assert environment.check(plain(app_url), plain(owner_url)) == []
    assert leftover_tables(owner_engine) == 0


def test_the_owner_as_application_role_is_reported(owner_url: URL, owner_engine: Engine) -> None:
    problems = environment.check(plain(owner_url), plain(owner_url))

    assert any("superusuário" in problem for problem in problems)
    assert leftover_tables(owner_engine) == 0


def test_a_role_that_skips_rls_fails_the_isolation_probe_itself(
    probes: dict[str, URL], owner_url: URL, owner_engine: Engine
) -> None:
    problems = environment.check(plain(probes["bypass"]), plain(owner_url))

    assert any("BYPASSRLS" in problem for problem in problems)
    assert any("outra empresa" in problem for problem in problems)
    assert leftover_tables(owner_engine) == 0


def test_missing_time_limits_are_reported(probes: dict[str, URL], owner_url: URL) -> None:
    problems = environment.check(plain(probes["untimed"]), plain(owner_url))

    assert [problem.split()[0] for problem in problems] == [
        "statement_timeout",
        "lock_timeout",
        "idle_in_transaction_session_timeout",
    ]


def test_the_temporary_table_is_dropped_when_the_probe_breaks(
    app_url: URL, owner_url: URL, owner_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(*args: object) -> list[str]:
        assert leftover_tables(owner_engine) == 1
        raise RuntimeError("queda no meio")

    monkeypatch.setattr(environment, "_probe", broken)

    with pytest.raises(RuntimeError):
        environment.check(plain(app_url), plain(owner_url))
    assert leftover_tables(owner_engine) == 0


@pytest.mark.parametrize(("app_as_owner", "exit_code"), [(False, 0), (True, 1)])
def test_the_command_reads_the_environment_and_never_prints_a_password(
    app_url: URL, owner_url: URL, app_as_owner: bool, exit_code: int
) -> None:
    application = owner_url if app_as_owner else app_url
    urls = {"DATABASE_URL": plain(application), "MIGRATION_DATABASE_URL": plain(owner_url)}

    done = subprocess.run(
        [sys.executable, "-m", "scripts.check_environment"],
        cwd=BACKEND,
        env=os.environ | urls,
        capture_output=True,
        text=True,
    )

    output = done.stdout + done.stderr
    assert done.returncode == exit_code, output
    assert str(app_url.password) not in output
    assert str(owner_url.password) not in output


def test_an_unreachable_database_fails_without_showing_the_address() -> None:
    urls = {
        "DATABASE_URL": "postgresql://app:senha-secreta@127.0.0.1:1/x",
        "MIGRATION_DATABASE_URL": "postgresql://dono:outra-secreta@127.0.0.1:1/x",
    }

    done = subprocess.run(
        [sys.executable, "-m", "scripts.check_environment"],
        cwd=BACKEND,
        env=os.environ | urls,
        capture_output=True,
        text=True,
    )

    assert done.returncode == 1
    assert "secreta" not in done.stdout + done.stderr
