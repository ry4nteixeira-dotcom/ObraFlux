"""SEC-14 e RNF-06: a cópia sai cifrada e volta inteira em um banco vazio."""

from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg import sql
from sqlalchemy.engine import URL

from scripts import backup
from scripts.setup_local_db import libpq
from tests.integration.accounts import Outbox, login, owner
from tests.integration.builders import new_client
from tests.integration.conftest import ORIGIN, MakeApp

PASSPHRASE = "senha-so-de-teste-" + "z" * 20
TEXT = "Reforma da Conceição"


def counts(url: URL) -> dict[str, int]:
    with psycopg.connect(libpq(url)) as conn:
        names = conn.execute(
            "select tablename from pg_tables where schemaname = 'public'"
        ).fetchall()
        query = sql.SQL("select count(*) from {}")
        return {
            name: conn.execute(query.format(sql.Identifier(name))).fetchone()[0]  # type: ignore[index]
            for (name,) in names
        }


@pytest.fixture
def probe(owner_url: URL) -> Iterator[None]:
    with psycopg.connect(libpq(owner_url), autocommit=True) as conn:
        conn.execute("create table backup_probe (name text)")
        conn.execute("insert into backup_probe values (%s)", [TEXT])
    yield
    with psycopg.connect(libpq(owner_url), autocommit=True) as conn:
        conn.execute("drop table backup_probe")


@pytest.fixture
def empty_url(owner_url: URL) -> Iterator[URL]:
    with backup.scratch_database(owner_url) as url:
        yield url


@pytest.fixture
def saved(owner_url: URL, tmp_path: Path, probe: None) -> Path:
    target = tmp_path / "copia.dump.gpg"
    backup.make(owner_url, target, PASSPHRASE)
    return target


def test_the_copy_is_encrypted(saved: Path) -> None:
    content = saved.read_bytes()
    assert not content.startswith(b"PGDMP")
    assert TEXT.encode() not in content


def test_everything_comes_back(saved: Path, owner_url: URL, empty_url: URL) -> None:
    backup.restore(saved, empty_url, PASSPHRASE)
    assert counts(empty_url) == counts(owner_url)
    with psycopg.connect(libpq(empty_url)) as conn:
        assert conn.execute("select name from backup_probe").fetchone() == (TEXT,)
        # a proteção entre empresas volta junto
        policies = conn.execute("select count(*) from pg_policies").fetchone()
        assert policies and policies[0] > 0


def test_wrong_passphrase_opens_nothing(saved: Path, empty_url: URL) -> None:
    with pytest.raises(backup.BackupError):
        backup.restore(saved, empty_url, "outra-senha-qualquer-" + "w" * 20)
    assert counts(empty_url) == {}


def test_never_restores_over_data(saved: Path, owner_url: URL) -> None:
    with pytest.raises(backup.BackupError, match="vazio"):
        backup.restore(saved, owner_url, PASSPHRASE)


def test_check_proves_the_copy(saved: Path, owner_url: URL) -> None:
    assert backup.check(saved, owner_url, PASSPHRASE) > 0


def test_short_passphrase_is_refused(owner_url: URL, tmp_path: Path) -> None:
    with pytest.raises(backup.BackupError):
        backup.make(owner_url, tmp_path / "x", "curta")


def test_check_needs_only_the_server(saved: Path, owner_url: URL) -> None:
    # no GitHub o PostgreSQL acabou de ser instalado: o banco do endereço ainda não existe
    server = owner_url.set(database="banco_que_nao_existe")
    assert backup.check(saved, server, PASSPHRASE) > 0


def test_the_application_works_on_the_recovered_database(
    identity_app: FastAPI,
    make_app: MakeApp,
    outbox: Outbox,
    owner_url: URL,
    app_url: URL,
    tmp_path: Path,
) -> None:
    """O ensaio da troca (T150): a cópia volta e o sistema entra nela com o papel de sempre."""
    boss = owner(identity_app, outbox)
    client = new_client(boss)
    target = tmp_path / "copia.dump.gpg"
    backup.make(owner_url, target, PASSPHRASE)

    with backup.scratch_database(owner_url) as recovered:
        backup.restore(target, recovered, PASSPHRASE)
        address = app_url.set(database=recovered.database, drivername="postgresql")
        app = make_app(DATABASE_URL=address.render_as_string(hide_password=False))
        with TestClient(app, headers={"Origin": ORIGIN}) as again:  # sobe: confere o papel
            assert login(again, boss.email).status_code == 200
            found = again.get(f"/api/v1/clients/{client['id']}")
            assert found.status_code == 200 and found.json()["name"] == client["name"]
        app.state.engine.dispose()
