"""SEC-20: apagar os dados de quem pede, sem mexer nos valores do histórico."""

from uuid import UUID

import pytest
from fastapi import FastAPI
from sqlalchemy import Engine, text

from scripts import privacy
from tests.integration.accounts import Outbox, Person, login, member, owner
from tests.integration.builders import (
    approved_budget,
    new_client,
    new_entry,
    new_worker,
    ok,
    sent_budget,
)
from tests.integration.test_two_factor import turn_on
from tests.integration.test_workforce import close, log, preview, record

NAME = "Zuleide Marinho"
EMAIL = "zuleide@exemplo.com"
PHONE = "11 90000-1234"


def company_text(engine: Engine, person: Person) -> str:
    """Tudo o que o banco guarda sobre a empresa, em um texto só."""
    company = person.me["organization"]["id"]
    found: list[str] = []
    with engine.connect() as db:
        tables = db.execute(
            text(
                "select table_name from information_schema.columns "
                "where table_schema = 'public' and column_name = 'organization_id'"
            )
        ).scalars()
        for table in [*tables, "organizations"]:
            column = "id" if table == "organizations" else "organization_id"
            rows = db.execute(
                text(f"select to_jsonb(t)::text from {table} t where {column} = :company"),  # noqa: S608
                {"company": company},
            ).scalars()
            found += rows
    return "\n".join(found)


def money(engine: Engine, person: Person) -> tuple[object, ...]:
    with engine.connect() as db:
        return tuple(
            db.execute(
                text(
                    "select (select sum(price_total) from budgets where organization_id = :c),"
                    " (select sum(amount) from finance_entries where organization_id = :c),"
                    " (select sum(base_contract_amount) from projects where organization_id = :c),"
                    " (select sum(amount) from work_logs where organization_id = :c)"
                ),
                {"c": person.me["organization"]["id"]},
            ).one()
        )


def story(app: FastAPI, outbox: Outbox) -> tuple[Person, str, str]:
    """Uma empresa com um cliente que virou obra e um profissional que já recebeu."""
    boss = owner(app, outbox)
    client = new_client(boss, name=NAME, email=EMAIL, phone=PHONE)
    budget = approved_budget(boss, client_id=client["id"], title=f"Casa de {NAME}")
    project = ok(boss.client.post(f"/api/v1/budgets/{budget['id']}/start-project", json={}))
    worker = new_worker(boss, name="Raimundo Teles", phone="11 95555-0000")
    ok(record(boss, project, log(worker)))
    ok(close(boss, preview(boss)), 201)
    return boss, client["id"], worker["id"]


def test_a_client_is_forgotten_and_the_money_stays(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss, client_id, _ = story(identity_app, outbox)
    project = ok(boss.client.get("/api/v1/projects"))["items"][0]
    new_entry(
        boss,
        direction="receivable",
        category="other",
        project_id=project["id"],
        description=f"Extra combinado com {NAME}",
    )
    before = money(owner_engine, boss)

    privacy.run(owner_engine, "client", UUID(client_id), apply=True)

    kept = company_text(owner_engine, boss)
    for secret in (NAME, "Marina Costa", EMAIL, PHONE):
        assert secret not in kept
    assert "Raimundo Teles" in kept
    assert money(owner_engine, boss) == before
    assert "privacy.client" in kept


def test_without_apply_nothing_changes(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss, client_id, _ = story(identity_app, outbox)
    before = company_text(owner_engine, boss)

    counts = privacy.run(owner_engine, "client", UUID(client_id), apply=False)

    assert counts["clients"] == 1
    assert company_text(owner_engine, boss) == before


def test_the_link_of_a_forgotten_client_stops_opening(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    client = new_client(boss, name=NAME)
    sent = sent_budget(boss, client_id=client["id"])

    privacy.run(owner_engine, "client", UUID(client["id"]), apply=True)

    with owner_engine.connect() as db:
        found = db.execute(
            text("select share_token_hash from budgets where id = :id"), {"id": sent["id"]}
        ).scalar_one()
    assert found is None
    # a tela do orçamento continua abrindo
    ok(boss.client.get(f"/api/v1/budgets/{sent['id']}"))


def test_a_worker_is_forgotten(identity_app: FastAPI, outbox: Outbox, owner_engine: Engine) -> None:
    boss, _, worker_id = story(identity_app, outbox)
    before = money(owner_engine, boss)

    privacy.run(owner_engine, "worker", UUID(worker_id), apply=True)

    kept = company_text(owner_engine, boss)
    assert "Raimundo Teles" not in kept and "95555-0000" not in kept
    assert NAME in kept
    assert money(owner_engine, boss) == before


def test_an_account_is_closed(identity_app: FastAPI, outbox: Outbox, owner_engine: Engine) -> None:
    boss = owner(identity_app, outbox)
    person = member(identity_app, outbox, boss, "manager")
    person.refresh()
    turn_on(person)

    privacy.run(owner_engine, "user", UUID(person.me["user"]["id"]), apply=True)

    assert person.client.get("/api/v1/me").status_code == 401
    assert login(person.client, person.email).status_code == 401
    with owner_engine.connect() as db:
        found = db.execute(
            text("select count(*) from users where email = :e"), {"e": person.email}
        ).scalar_one()
    assert found == 0
    assert person.email not in company_text(owner_engine, boss)


def test_the_only_owner_cannot_just_leave(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    with pytest.raises(privacy.PrivacyError, match="proprietári"):
        privacy.run(owner_engine, "user", UUID(boss.me["user"]["id"]), apply=True)


def test_closing_a_company_leaves_only_the_record(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss, _, _ = story(identity_app, outbox)
    other, _, _ = story(identity_app, outbox)
    untouched = company_text(owner_engine, other)

    privacy.run(owner_engine, "company", UUID(boss.me["organization"]["id"]), apply=True)

    kept = company_text(owner_engine, boss).splitlines()
    assert len(kept) == 2  # a empresa sem nome e o registro do encerramento
    assert NAME not in "".join(kept) and "Reformas Souza" not in "".join(kept)
    assert login(boss.client, boss.email).status_code == 401
    assert company_text(owner_engine, other) == untouched


def test_unknown_id_is_refused(owner_engine: Engine) -> None:
    with pytest.raises(privacy.PrivacyError):
        privacy.run(owner_engine, "client", UUID(int=1), apply=True)
