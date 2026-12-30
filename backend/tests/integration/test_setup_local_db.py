"""O preparo local entrega um banco em UTF8, venha o servidor como vier (RNF-09).

Um PostgreSQL instalado sem idioma definido nasce em SQL_ASCII: os bancos herdam
isso, os acentos ficam sem conferência e o SQLAlchemy não consegue conectar.
"""

import uuid
from collections.abc import Iterator

import psycopg
import pytest
from psycopg import sql
from sqlalchemy.engine import URL

from scripts import setup_local_db


def _connect(owner_url: URL) -> psycopg.Connection:
    url = owner_url.set(drivername="postgresql", database="postgres")
    return psycopg.connect(
        url.render_as_string(hide_password=False), autocommit=True, client_encoding="utf8"
    )


@pytest.fixture
def scratch_url(owner_url: URL) -> Iterator[URL]:
    """Um banco descartável, apagado no fim."""
    url = owner_url.set(database=f"tmp_encoding_{uuid.uuid4().hex[:8]}")
    yield url
    assert url.database
    with _connect(owner_url) as conn:
        conn.execute(sql.SQL("drop database if exists {}").format(sql.Identifier(url.database)))


def _encoding(url: URL) -> str:
    with _connect(url) as conn:
        row = conn.execute(
            "select pg_encoding_to_char(encoding) from pg_database where datname = %s",
            [url.database],
        ).fetchone()
    assert row
    return str(row[0])


def test_new_database_is_created_in_utf8(scratch_url: URL) -> None:
    setup_local_db._create_database(scratch_url)

    assert _encoding(scratch_url) == "UTF8"


def test_existing_database_in_another_encoding_is_refused(scratch_url: URL) -> None:
    assert scratch_url.database
    with _connect(scratch_url) as conn:
        conn.execute(
            sql.SQL("create database {} encoding 'SQL_ASCII' locale 'C' template template0").format(
                sql.Identifier(scratch_url.database)
            )
        )

    with pytest.raises(SystemExit, match="precisa ser UTF8"):
        setup_local_db._create_database(scratch_url)
