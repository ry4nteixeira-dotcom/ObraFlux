"""Cópia de segurança do banco, sempre cifrada (SEC-14, RNF-06).

Uso, na pasta backend:
    python -m scripts.backup make ARQUIVO      copia MIGRATION_DATABASE_URL
    python -m scripts.backup check ARQUIVO     recupera em banco descartável de CHECK_DATABASE_URL
    python -m scripts.backup restore ARQUIVO   recupera no banco vazio de RESTORE_DATABASE_URL

Os três leem BACKUP_PASSPHRASE. Precisam de gpg, pg_dump e pg_restore (versão do servidor ou mais
nova). A conexão vai para eles por variáveis de ambiente, nunca pela linha de comando.
"""

import os
import secrets
import subprocess
import sys
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import psycopg
from psycopg import sql
from sqlalchemy.engine import URL

from app.core.db import sqlalchemy_url
from scripts.setup_local_db import APP_ROLE, libpq

MINIMUM_PASSPHRASE = 24


class BackupError(RuntimeError):
    pass


def _libpq_environment(url: URL) -> dict[str, str]:
    values = {
        "PGHOST": url.host,
        "PGPORT": str(url.port) if url.port else None,
        "PGUSER": url.username,
        "PGPASSWORD": str(url.password) if url.password else None,
        "PGDATABASE": url.database,
        "PGSSLMODE": url.query.get("sslmode"),
        "PGCHANNELBINDING": url.query.get("channel_binding"),
    }
    return os.environ | {name: str(value) for name, value in values.items() if value}


def _run(command: list[str], environment: dict[str, str], stdin: str | None = None) -> str:
    done = subprocess.run(command, env=environment, input=stdin, capture_output=True, text=True)
    if done.returncode:
        # as ferramentas não repetem a senha; o final do erro diz o que faltou
        raise BackupError(f"{command[0]} falhou: {done.stderr.strip()[-600:]}")
    return done.stdout


def _gpg(arguments: list[str], passphrase: str, home: str) -> None:
    command = ["gpg", "--batch", "--quiet", "--pinentry-mode", "loopback", "--passphrase-fd", "0"]
    _run(command + arguments, os.environ | {"GNUPGHOME": home}, stdin=passphrase)


def make(source: URL, target: Path, passphrase: str) -> None:
    if len(passphrase) < MINIMUM_PASSPHRASE:
        raise BackupError(f"BACKUP_PASSPHRASE precisa de {MINIMUM_PASSPHRASE} caracteres ou mais.")
    with tempfile.TemporaryDirectory() as folder:
        plain = Path(folder) / "copia.dump"
        _run(
            ["pg_dump", "--format=custom", "--no-owner", f"--file={plain}"],
            _libpq_environment(source),
        )
        _gpg(
            [
                "--symmetric",
                "--cipher-algo",
                "AES256",
                "--output",
                str(target),
                "--yes",
                str(plain),
            ],
            passphrase,
            folder,
        )


@contextmanager
def _opened(source: Path, passphrase: str) -> Iterator[tuple[Path, list[str]]]:
    """A cópia decifrada em uma pasta temporária, com a lista do que será recuperado."""
    with tempfile.TemporaryDirectory() as folder:
        plain = Path(folder) / "copia.dump"
        _gpg(["--decrypt", "--output", str(plain), str(source)], passphrase, folder)
        listing = _run(["pg_restore", "--list", str(plain)], dict(os.environ))
        # privilégios padrão são de papéis do provedor, que não existem em outro servidor
        wanted = [line for line in listing.splitlines() if " DEFAULT ACL " not in line]
        yield plain, wanted


def _require_empty(target: URL) -> None:
    with psycopg.connect(libpq(target)) as conn:
        found = conn.execute("select 1 from pg_tables where schemaname = 'public'").fetchone()
        role = conn.execute("select 1 from pg_roles where rolname = %s", [APP_ROLE]).fetchone()
    if found:
        raise BackupError("O banco de destino precisa estar vazio.")
    if not role:
        raise BackupError(f"Crie antes o papel {APP_ROLE} (scripts/create_app_role.sql).")


def _load(plain: Path, wanted: list[str], target: URL) -> None:
    chosen = plain.with_name("lista.txt")
    chosen.write_text("\n".join(wanted) + "\n", encoding="utf-8")
    assert target.database
    _run(
        [
            "pg_restore",
            "--no-owner",
            "--exit-on-error",
            "--single-transaction",
            f"--use-list={chosen}",
            f"--dbname={target.database}",
            str(plain),
        ],
        _libpq_environment(target),
    )


def restore(source: Path, target: URL, passphrase: str) -> None:
    _require_empty(target)
    with _opened(source, passphrase) as (plain, wanted):
        _load(plain, wanted, target)


@contextmanager
def scratch_database(server: URL) -> Iterator[URL]:
    """Um banco vazio, criado agora e apagado na saída."""
    name = f"obraflux_copia_{secrets.token_hex(4)}"
    with psycopg.connect(libpq(server), autocommit=True) as conn:
        conn.execute(sql.SQL("create database {}").format(sql.Identifier(name)))
    try:
        yield server.set(database=name)
    finally:
        with psycopg.connect(libpq(server), autocommit=True) as conn:
            drop = sql.SQL("drop database {} with (force)")
            conn.execute(drop.format(sql.Identifier(name)))


def check(source: Path, server: URL, passphrase: str) -> int:
    """Recupera a cópia inteira em um banco descartável. Devolve quantas tabelas voltaram."""
    # do endereço só vale o servidor: o banco que ele cita pode ainda não existir
    server = server.set(database="postgres")
    with psycopg.connect(libpq(server), autocommit=True) as conn:
        if not conn.execute("select 1 from pg_roles where rolname = %s", [APP_ROLE]).fetchone():
            conn.execute(sql.SQL("create role {} nologin").format(sql.Identifier(APP_ROLE)))
    with _opened(source, passphrase) as (plain, wanted), scratch_database(server) as target:
        _load(plain, wanted, target)
        expected = sum(" TABLE DATA " in line for line in wanted)
        with psycopg.connect(libpq(target)) as conn:
            tables = conn.execute(
                "select count(*) from pg_tables where schemaname = 'public'"
            ).fetchone()
            version = conn.execute("select version_num from alembic_version").fetchone()
    if not version or not tables or tables[0] < expected or not expected:
        raise BackupError("A cópia foi aberta, mas o banco recuperado está incompleto.")
    return int(tables[0])


def _url(variable: str) -> URL:
    value = os.environ.get(variable)
    if not value:
        raise BackupError(f"Variável ausente: {variable}.")
    return sqlalchemy_url(value)


def main(arguments: list[str]) -> None:
    if len(arguments) != 2 or arguments[0] not in {"make", "check", "restore"}:
        sys.exit("Uso: python -m scripts.backup make|check|restore ARQUIVO")
    action, file = arguments[0], Path(arguments[1])
    passphrase = os.environ.get("BACKUP_PASSPHRASE", "")
    try:
        if action == "make":
            make(_url("MIGRATION_DATABASE_URL"), file, passphrase)
            print(f"Cópia cifrada em {file} ({file.stat().st_size} bytes)")
        elif action == "check":
            tables = check(file, _url("CHECK_DATABASE_URL"), passphrase)
            print(f"Cópia conferida: {tables} tabelas recuperadas")
        else:
            restore(file, _url("RESTORE_DATABASE_URL"), passphrase)
            print("Cópia recuperada")
    except BackupError as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main(sys.argv[1:])
