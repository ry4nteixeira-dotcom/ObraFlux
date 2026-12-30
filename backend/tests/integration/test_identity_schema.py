"""O banco isola as empresas mesmo que a aplicação esqueça o filtro (SEC-01, DATABASE §9)."""

from collections.abc import Iterator
from dataclasses import dataclass
from uuid import UUID, uuid4

import pytest
from sqlalchemy import Connection, Engine, text
from sqlalchemy.exc import IntegrityError, ProgrammingError


@dataclass
class Company:
    org: UUID
    owner: UUID
    membership: UUID
    token: bytes


def act_as(connection: Connection, user: UUID | None, org: UUID | None) -> None:
    connection.execute(
        text("select set_config('app.user_id', :u, true), set_config('app.org_id', :o, true)"),
        {"u": str(user or ""), "o": str(org or "")},
    )


def add_company(connection: Connection) -> Company:
    company = Company(uuid4(), uuid4(), uuid4(), uuid4().bytes)
    act_as(connection, company.owner, company.org)
    values = {
        "org": company.org,
        "user": company.owner,
        "membership": company.membership,
        "token": company.token,
        "email": f"{company.owner.hex}@exemplo.com",
    }
    for statement in (
        "insert into users (id, email, name, password_hash) values (:user, :email, 'Ana', 'x')",
        "insert into organizations (id, name) values (:org, 'Empresa')",
        "insert into memberships (id, organization_id, user_id, role) "
        "values (:membership, :org, :user, 'owner')",
        "insert into invitations (organization_id, email, role, token_hash, invited_by, "
        "expires_at) "
        "values (:org, 'x' || :email, 'field', :token, :user, now() + interval '1 day')",
        "insert into audit_log (organization_id, actor_user_id, action, entity_type, entity_id) "
        "values (:org, :user, 'organization.created', 'organization', :org)",
    ):
        connection.execute(text(statement), values)
    return company


@pytest.fixture
def two(app_engine: Engine) -> Iterator[tuple[Connection, Company, Company]]:
    """Duas empresas numa transação que é desfeita no fim."""
    with app_engine.connect() as connection:
        transaction = connection.begin()
        try:
            yield connection, add_company(connection), add_company(connection)
        finally:
            transaction.rollback()


def count(connection: Connection, table: str) -> int:
    # nomes fixos dos testes
    return int(connection.execute(text(f"select count(*) from {table}")).scalar_one())  # noqa: S608


@pytest.mark.parametrize("table", ["organizations", "memberships", "invitations", "audit_log"])
def test_each_company_sees_only_its_own_rows(two, table: str) -> None:
    connection, first, _ = two

    act_as(connection, first.owner, first.org)

    assert count(connection, table) == 1


@pytest.mark.parametrize("table", ["organizations", "memberships", "invitations", "audit_log"])
def test_nothing_is_visible_without_a_context(two, table: str) -> None:
    connection, _, _ = two

    act_as(connection, None, None)

    assert count(connection, table) == 0


def test_a_person_sees_their_companies_before_choosing_one(two) -> None:
    connection, first, _ = two

    act_as(connection, first.owner, None)

    assert count(connection, "memberships") == 1
    assert count(connection, "organizations") == 1
    assert count(connection, "invitations") == 0


@pytest.mark.parametrize(
    "statement",
    [
        "insert into invitations "
        "(organization_id, email, role, token_hash, invited_by, expires_at) "
        "values (:other, 'i@exemplo.com', 'field', 'z', :user, now())",
        "insert into memberships (organization_id, user_id, role) values (:other, :user, 'admin')",
        "insert into audit_log (organization_id, action, entity_type, entity_id) "
        "values (:other, 'x', 'x', :other)",
    ],
)
def test_writing_for_another_company_is_refused(two, statement: str) -> None:
    connection, first, second = two
    act_as(connection, first.owner, first.org)

    with pytest.raises(ProgrammingError, match="row-level security"):
        connection.execute(text(statement), {"other": second.org, "user": first.owner})


@pytest.mark.parametrize(
    "statement",
    [
        "update audit_log set action = 'outra'",
        "delete from audit_log",
        "delete from organizations",
        "delete from memberships",
        "delete from invitations",
        "delete from users",
    ],
)
def test_history_cannot_be_erased(two, statement: str) -> None:
    connection, first, _ = two
    act_as(connection, first.owner, first.org)

    with pytest.raises(ProgrammingError, match="permission denied"):
        connection.execute(text(statement))


def test_an_invitation_token_is_found_without_a_context(two) -> None:
    connection, first, _ = two
    act_as(connection, None, None)

    found = connection.execute(
        text("select organization_id from resolve_invitation_token(:t)"), {"t": first.token}
    ).scalar_one()

    assert found == first.org


def test_a_company_has_only_one_owner(two) -> None:
    connection, first, second = two
    act_as(connection, first.owner, first.org)

    with pytest.raises(IntegrityError, match="memberships_one_owner_uq"):
        connection.execute(
            text(
                "insert into memberships (organization_id, user_id, role) "
                "values (:org, :user, 'owner')"
            ),
            {"org": first.org, "user": second.owner},
        )
