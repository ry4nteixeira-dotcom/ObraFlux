import pytest

from app.core.db import sqlalchemy_url
from scripts.setup_local_db import as_test_database, check_urls

APP = "postgresql://obraflux_app:segredo@localhost:5432/obraflux"
OWNER = "postgresql://postgres:segredo@localhost:5432/obraflux"


def test_local_urls_are_accepted() -> None:
    check_urls(sqlalchemy_url(APP), sqlalchemy_url(OWNER))


@pytest.mark.parametrize(
    ("app_url", "owner_url", "reason"),
    [
        (APP.replace("localhost", "db.example.com"), OWNER, "local"),
        (APP, OWNER.replace("localhost", "db.example.com"), "local"),
        (APP.replace("obraflux_app", "postgres"), OWNER, "obraflux_app"),
        (APP.replace(":segredo", ""), OWNER, "senha"),
        (APP, OWNER.replace("/obraflux", "/outro"), "mesmo banco"),
    ],
)
def test_unsafe_urls_are_refused(app_url: str, owner_url: str, reason: str) -> None:
    with pytest.raises(SystemExit, match=reason):
        check_urls(sqlalchemy_url(app_url), sqlalchemy_url(owner_url))


def test_test_database_has_its_own_name() -> None:
    assert as_test_database(sqlalchemy_url(APP)).database == "obraflux_test"
