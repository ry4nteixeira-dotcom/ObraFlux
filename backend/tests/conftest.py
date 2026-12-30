"""Os testes de integração rodam como obraflux_app, em um banco próprio (_test).

Nunca como dono: nesse papel o RLS é ignorado e o teste de isolamento passaria
sem provar nada.
"""

import os
from collections.abc import Iterator

import pytest
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import URL

from app.core.db import sqlalchemy_url
from scripts.setup_local_db import APP_ROLE, as_test_database


def _test_url(variable: str) -> URL:
    value = os.environ.get(variable)
    if not value:
        pytest.fail(
            f"{variable} ausente. Rode: uv run --env-file ../.env pytest "
            "(e antes, scripts.setup_local_db).",
            pytrace=False,
        )
    return as_test_database(sqlalchemy_url(value))


@pytest.fixture(scope="session")
def owner_url() -> URL:
    return _test_url("MIGRATION_DATABASE_URL")


@pytest.fixture(scope="session")
def app_url() -> URL:
    return _test_url("DATABASE_URL")


@pytest.fixture(scope="session")
def owner_engine(owner_url: URL) -> Iterator[Engine]:
    engine = create_engine(owner_url)
    yield engine
    engine.dispose()


@pytest.fixture(scope="session")
def app_engine(app_url: URL) -> Iterator[Engine]:
    engine = create_engine(app_url)
    with engine.connect() as connection:
        user = connection.execute(text("select current_user")).scalar_one()
    if user != APP_ROLE:
        pytest.fail(f"Os testes precisam rodar como {APP_ROLE}, não como {user}.", pytrace=False)
    yield engine
    engine.dispose()
