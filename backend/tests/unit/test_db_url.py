from app.core.db import sqlalchemy_url


def test_plain_postgres_url_uses_psycopg_driver() -> None:
    url = sqlalchemy_url("postgresql://u:p%40ss@localhost:5432/obraflux?sslmode=require")

    assert url.drivername == "postgresql+psycopg"
    assert url.password == "p@ss"
    assert url.query["sslmode"] == "require"
