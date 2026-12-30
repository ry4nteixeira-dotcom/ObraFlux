"""RF-05: cadastrar, buscar e arquivar clientes."""

import pytest
from fastapi import FastAPI

from tests.integration.accounts import Outbox, owner
from tests.integration.builders import (
    fields,
    new_budget,
    new_client,
    new_id,
    ok,
    queries,
    refused,
)

URL = "/api/v1/clients"


def test_a_client_is_created_read_and_edited(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    created = new_client(
        boss,
        name="  Marina Costa ",
        email="MARINA@exemplo.com",
        phone="(11) 90000-0000",
        document="000.000.000-00",
        address="Rua das Palmeiras, 302",
        notes="Prefere falar de manhã.",
    )

    assert created == {
        "id": created["id"],
        "name": "Marina Costa",
        "email": "marina@exemplo.com",
        "phone": "(11) 90000-0000",
        "document": "000.000.000-00",
        "address": "Rua das Palmeiras, 302",
        "notes": "Prefere falar de manhã.",
        "archived": False,
    }
    assert ok(boss.client.get(f"{URL}/{created['id']}")) == created

    changed = ok(
        boss.client.patch(f"{URL}/{created['id']}", json={"name": "Marina C.", "phone": None})
    )

    assert changed == created | {"name": "Marina C.", "phone": None}


def test_repeating_the_same_creation_does_not_duplicate(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    client_id = new_id()
    new_client(boss, id=client_id)

    again = boss.client.post(URL, json={"id": client_id, "name": "Marina Costa"})

    refused(again, 409, "already_exists")
    assert ok(boss.client.get(URL))["total"] == 1


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"name": "a"}, "name"),
        ({"name": " " * 5}, "name"),
        ({"name": "a" * 161}, "name"),
        ({"name": "Ana\x00"}, "name"),
        ({"name": "Ana", "email": "errado"}, "email"),
        ({"name": "Ana", "phone": "1" * 31}, "phone"),
        ({"name": "Ana", "document": "1" * 21}, "document"),
        ({"name": "Ana", "address": "a" * 301}, "address"),
        ({"name": "Ana", "notes": "a" * 2001}, "notes"),
        ({"name": "Ana", "organization_id": new_id()}, "organization_id"),
    ],
)
def test_bad_client_data_points_at_the_field(
    identity_app: FastAPI, outbox: Outbox, body: dict[str, object], field: str
) -> None:
    assert fields(owner(identity_app, outbox).client.post(URL, json=body)) == [field]


def test_the_name_cannot_be_erased(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    created = new_client(boss)

    assert fields(boss.client.patch(f"{URL}/{created['id']}", json={"name": None})) == ["name"]


@pytest.mark.parametrize(
    ("search", "found"),
    [
        ("joao", ["João Conceição"]),
        ("CONCEIÇÃO", ["João Conceição"]),
        ("ilha", ["Condomínio Ilha Verde"]),
        ("90000", ["Condomínio Ilha Verde"]),
        ("contato@", ["Condomínio Ilha Verde"]),
        ("50%", []),
        ("_", []),
        ("", ["Condomínio Ilha Verde", "João Conceição"]),
    ],
)
def test_searching_ignores_case_and_accents(
    identity_app: FastAPI, outbox: Outbox, search: str, found: list[str]
) -> None:
    boss = owner(identity_app, outbox)
    new_client(boss, name="João Conceição")
    new_client(
        boss, name="Condomínio Ilha Verde", email="contato@exemplo.com", phone="(11) 90000-0000"
    )

    listed = ok(boss.client.get(URL, params={"search": search}))

    assert [client["name"] for client in listed["items"]] == found
    assert listed["total"] == len(found)


def test_archived_clients_leave_the_list_and_new_budgets(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    client = new_client(boss)
    budget = new_budget(boss, client["id"])

    assert ok(boss.client.post(f"{URL}/{client['id']}/archive"))["archived"] is True

    assert ok(boss.client.get(URL))["items"] == []
    assert [item["id"] for item in ok(boss.client.get(f"{URL}?archived=true"))["items"]] == [
        client["id"]
    ]
    body = {"client_id": client["id"], "title": "Outra reforma"}
    refused(boss.client.post("/api/v1/budgets", json=body), 409, "client_archived")
    # o histórico continua: o orçamento de antes abre e mostra o nome
    assert (
        ok(boss.client.get(f"/api/v1/budgets/{budget['id']}"))["client"]["name"] == client["name"]
    )

    assert ok(boss.client.post(f"{URL}/{client['id']}/unarchive"))["archived"] is False
    new_budget(boss, client["id"])


def test_listing_uses_the_same_queries_for_one_and_for_fifty(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    new_client(boss)
    with queries(identity_app) as one:
        ok(boss.client.get(URL))
    for index in range(50):
        new_client(boss, name=f"Cliente {index}")
    with queries(identity_app) as many:
        listed = ok(boss.client.get(URL))

    assert (len(listed["items"]), listed["total"]) == (50, 51)
    assert len(many) == len(one) <= 10
