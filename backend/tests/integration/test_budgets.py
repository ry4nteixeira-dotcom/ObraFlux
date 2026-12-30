"""RF-06 a RF-08 e RF-23; RN-01 a RN-07: do rascunho ao envio."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import Engine, text

from tests.integration.accounts import Outbox, Person, browser, member, owner, signup
from tests.integration.builders import (
    draft,
    fields,
    in_days,
    item,
    new_budget,
    new_client,
    new_id,
    ok,
    queries,
    reference_budget,
    reference_stages,
    refused,
    save,
    send,
    sent_budget,
)

URL = "/api/v1/budgets"


def read(person: Person, budget_id: str) -> dict[str, Any]:
    return ok(person.client.get(f"{URL}/{budget_id}"))


def expire(engine: Engine, budget_id: str) -> None:
    """Só o tempo vence um orçamento: aqui a validade é posta no passado direto no banco."""
    with engine.begin() as connection:
        connection.execute(
            text("update budgets set valid_until = '2020-01-01' where id = :id"), {"id": budget_id}
        )


# rascunho


def test_a_new_budget_is_an_empty_draft_with_its_number(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    client = new_client(boss)

    first = new_budget(boss, client["id"], title="  Reforma da cozinha ")
    second = new_budget(boss, client["id"], valid_until=None)

    assert (first["number"], first["revision"], first["status"]) == (1, 1, "draft")
    assert first["title"] == "Reforma da cozinha"
    assert first["client"] == {"id": client["id"], "name": "Marina Costa", "email": None}
    assert first["stages"] == []
    assert first["cost_total"] == first["price_total"] == "0.00"
    assert first["effective_margin"] is None
    assert (second["number"], second["valid_until"]) == (2, None)


def test_the_reference_budget_is_calculated_by_the_server(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)

    saved = reference_budget(boss)

    assert saved["cost_total"] == "6200.00"
    assert saved["items_total"] == "8266.46"
    assert saved["discount_amount"] == "66.46"
    assert saved["price_total"] == "8200.00"
    assert saved["effective_margin"] == "24.39"
    assert saved["margin_percent"] == "25.00"
    assert [(stage["name"], stage["cost"], stage["price"]) for stage in saved["stages"]] == [
        ("Alvenaria", "3200.00", "4266.56"),
        ("Revestimento", "3000.00", "3999.90"),
    ]
    first = saved["stages"][0]["items"][0]
    assert (first["quantity"], first["unit_cost"], first["line_cost"], first["line_price"]) == (
        "100",
        "12.00",
        "1200.00",
        "1599.96",
    )
    assert saved["lock_version"] == 2
    assert saved["updated_by_name"] == "Ana Souza"
    assert read(boss, saved["id"]) == saved


def test_the_order_is_the_one_that_was_sent(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    saved = reference_budget(boss)
    stages = [
        {
            "id": stage["id"],
            "name": stage["name"],
            "items": [
                {key: line[key] for key in item("x", "1", "un", "1.00")}
                for line in reversed(stage["items"])
            ],
        }
        for stage in reversed(saved["stages"])
    ]

    again = ok(save(boss, saved, stages=stages))

    assert [stage["name"] for stage in again["stages"]] == ["Revestimento", "Alvenaria"]
    assert [line["description"] for line in again["stages"][0]["items"]] == [
        "Azulejista",
        "Porcelanato",
    ]


def test_an_unfinished_draft_can_be_saved(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    stages = [{"id": new_id(), "name": "", "items": [item("", "1", "", "0.00")]}]

    saved = ok(save(boss, new_budget(boss), stages=stages, discount_amount="0.00"))

    assert saved["price_total"] == "0.00"
    assert saved["stages"][0]["items"][0]["description"] == ""


def test_repeating_the_same_creation_does_not_duplicate(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    budget = new_budget(boss, id=new_id())

    again = boss.client.post(
        URL,
        json={"id": budget["id"], "client_id": budget["client"]["id"], "title": budget["title"]},
    )

    refused(again, 409, "already_exists")
    assert new_budget(boss)["number"] == 2  # o número da tentativa repetida não se perdeu


def test_two_budgets_at_the_same_time_get_different_numbers(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    client = new_client(boss)

    with ThreadPoolExecutor(4) as pool:
        made = list(pool.map(lambda _: new_budget(boss, client["id"])["number"], range(8)))

    assert sorted(made) == list(range(1, 9))


BIG = "9" * 10

BAD_DRAFTS: list[tuple[dict[str, Any], str]] = [
    ({"title": "a"}, "title"),
    ({"title": "a" * 161}, "title"),
    ({"terms": "a" * 5001}, "terms"),
    ({"markup_percent": "1000.00"}, "markup_percent"),
    ({"markup_percent": "-1.00"}, "markup_percent"),
    ({"markup_percent": 33.33}, "markup_percent"),
    ({"discount_amount": "1.234"}, "discount_amount"),
    ({"valid_until": "1999-12-31"}, "valid_until"),
    ({"valid_until": "2101-01-01"}, "valid_until"),
    ({"price_total": "1.00"}, "price_total"),
    ({"stages": [{"id": new_id(), "name": "a" * 161, "items": []}]}, "stages.0.name"),
    ({"stages": [{"id": new_id(), "name": "E", "items": []}] * 51}, "stages"),
]
BAD_ITEMS: list[tuple[dict[str, Any], str]] = [
    ({"quantity": "0"}, "quantity"),
    ({"quantity": "-1"}, "quantity"),
    ({"quantity": "1.00001"}, "quantity"),
    ({"quantity": "1000000.0001"}, "quantity"),
    ({"quantity": 10}, "quantity"),
    ({"quantity": "NaN"}, "quantity"),
    ({"quantity": "١"}, "quantity"),
    ({"unit_cost": BIG + ".00"}, "unit_cost"),
    ({"unit_cost": "0.001"}, "unit_cost"),
    ({"category": "imposto"}, "category"),
    ({"description": "a" * 301}, "description"),
    ({"unit": "a" * 11}, "unit"),
    ({"line_price": "1.00"}, "line_price"),
]


@pytest.mark.parametrize(("changes", "field"), BAD_DRAFTS)
def test_bad_budget_data_points_at_the_field(
    identity_app: FastAPI, outbox: Outbox, changes: dict[str, Any], field: str
) -> None:
    boss = owner(identity_app, outbox)

    assert fields(save(boss, new_budget(boss), **changes)) == [field]


@pytest.mark.parametrize(("changes", "field"), BAD_ITEMS)
def test_bad_item_data_points_at_the_line(
    identity_app: FastAPI, outbox: Outbox, changes: dict[str, Any], field: str
) -> None:
    boss = owner(identity_app, outbox)
    line = item("Tinta", "1", "un", "10.00") | changes
    stages = [{"id": new_id(), "name": "Pintura", "items": [line]}]

    assert fields(save(boss, new_budget(boss), stages=stages)) == [f"stages.0.items.0.{field}"]


def test_amounts_have_a_limit_even_when_calculated(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    budget = new_budget(boss)

    def stages(*lines: dict[str, Any]) -> list[dict[str, Any]]:
        return [{"id": new_id(), "name": "Obra", "items": list(lines)}]

    huge = item("Tudo", "1000000", "un", "999999999.99")
    body = refused(save(boss, budget, stages=stages(huge)), 422, "amount_too_large")
    assert body["errors"] == [{"field": "stages.0.items.0.unit_cost", "code": "amount_too_large"}]
    half = [item("Metade", "1", "un", "600000000.00") for _ in range(2)]
    refused(
        save(boss, budget, stages=stages(*half), markup_percent="0.00"), 422, "amount_too_large"
    )
    limit = stages(item("No limite", "1", "un", "999999999.99"))
    saved = ok(save(boss, budget, stages=limit, markup_percent="0.00", discount_amount="0.00"))
    assert saved["price_total"] == "999999999.99"


def test_the_discount_cannot_exceed_the_sum(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    budget = new_budget(boss)

    assert fields(save(boss, budget, discount_amount="8266.47")) == ["discount_amount"]
    assert ok(save(boss, budget, discount_amount="8266.46"))["price_total"] == "0.00"


def test_the_same_id_twice_is_refused(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    line = item("Tinta", "1", "un", "10.00")
    stages = [{"id": new_id(), "name": "Pintura", "items": [line, line]}]

    assert fields(save(boss, new_budget(boss), stages=stages)) == ["stages.0.items.1.id"]


def test_five_hundred_items_fit_and_one_more_does_not(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    budget = new_budget(boss)

    def stages(count: int) -> list[dict[str, Any]]:
        lines = [item(f"Serviço {index}", "2", "un", "35.00") for index in range(count)]
        return [
            {"id": new_id(), "name": f"Etapa {start}", "items": lines[start::10]}
            for start in range(10)
        ]

    saved = ok(save(boss, budget, stages=stages(500), discount_amount="0.00"))
    assert saved["cost_total"] == "35000.00"
    assert fields(save(boss, saved, stages=stages(501))) == ["stages"]


def test_saving_over_someone_else_is_refused(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    manager = member(identity_app, outbox, boss, "manager")
    opened = new_budget(boss)
    ok(save(manager, opened, title="Título do gestor"))

    refused(save(boss, opened, title="Título do dono"), 409, "stale_version")

    now = read(boss, opened["id"])
    assert (now["title"], now["updated_by_name"]) == ("Título do gestor", "Pessoa manager")


def test_only_one_of_two_simultaneous_saves_wins(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    opened = new_budget(boss)

    with ThreadPoolExecutor(2) as pool:
        codes = sorted(
            answer.status_code for answer in pool.map(lambda _: save(boss, opened), range(2))
        )

    assert codes == [200, 409]
    assert read(boss, opened["id"])["lock_version"] == 2


def test_an_archived_client_stays_only_where_it_was(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    budget = new_budget(boss)
    other = new_client(boss, name="Café Mirante")
    for client_id in (budget["client"]["id"], other["id"]):
        ok(boss.client.post(f"/api/v1/clients/{client_id}/archive"))

    saved = ok(save(boss, budget))

    assert saved["client"]["id"] == budget["client"]["id"]
    refused(save(boss, saved, client_id=other["id"]), 409, "client_archived")
    refused(save(boss, saved, client_id=new_id()), 404, "not_found")


# excluir


def test_only_a_first_draft_is_deleted(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    budget = reference_budget(boss)

    assert boss.client.delete(f"{URL}/{budget['id']}").status_code == 204

    assert boss.client.get(f"{URL}/{budget['id']}").status_code == 404
    sent = sent_budget(boss)
    refused(boss.client.delete(f"{URL}/{sent['id']}"), 409, "budget_not_deletable")
    revision = ok(boss.client.post(f"{URL}/{sent['id']}/revise"), 201)
    refused(boss.client.delete(f"{URL}/{revision['id']}"), 409, "budget_not_deletable")


# enviar


def test_sending_freezes_the_budget(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    budget = reference_budget(boss)

    sent = ok(send(boss, budget))

    assert (sent["status"], sent["expired"]) == ("sent", False)
    assert sent["sent_at"]
    assert sent["price_total"] == "8200.00"
    refused(save(boss, sent), 409, "budget_not_editable")
    refused(send(boss, sent), 409, "budget_not_editable")


def test_what_was_seen_is_what_is_sent(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    seen = reference_budget(boss)
    ok(save(boss, seen, title="Mudou depois"))

    refused(send(boss, seen), 409, "stale_version")


def test_sending_needs_a_confirmed_email(identity_app: FastAPI, outbox: Outbox) -> None:
    client = browser(identity_app)
    me = signup(client)
    boss = Person(client, me["user"]["email"], me)

    refused(send(boss, reference_budget(boss)), 403, "email_not_verified")


def test_everything_missing_is_told_at_once(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    empty = new_budget(boss, valid_until=None)

    body = refused(send(boss, empty), 422, "budget_incomplete")
    assert body["errors"] == [
        {"field": "stages", "code": "missing"},
        {"field": "valid_until", "code": "must_be_today_or_later"},
    ]

    free = [{"id": new_id(), "name": " ", "items": [item(" ", "1", "un", "0.00")]}]
    unfinished = ok(save(boss, empty, stages=free, discount_amount="0.00", valid_until=in_days(-3)))
    body = refused(send(boss, unfinished), 422, "budget_incomplete")
    assert body["errors"] == [
        {"field": "stages.0.name", "code": "missing"},
        {"field": "stages.0.items.0.description", "code": "missing"},
        {"field": "price_total", "code": "must_be_positive"},
        {"field": "valid_until", "code": "must_be_today_or_later"},
    ]


def test_validity_uses_the_day_of_the_company(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    """Na mesma hora, já é amanhã em Kiritimati e ainda é hoje ou ontem em Pago Pago."""
    boss = owner(identity_app, outbox)
    company = boss.me["organization"]["id"]

    def moved_to(timezone: str) -> str:
        with owner_engine.begin() as connection:
            connection.execute(
                text("update organizations set timezone = :zone where id = :id"),
                {"zone": timezone, "id": company},
            )
            return str(
                connection.execute(
                    text("select (now() at time zone :zone)::date"), {"zone": timezone}
                ).scalar_one()
            )

    behind = moved_to("Pacific/Pago_Pago")
    budget = reference_budget(boss, valid_until=behind)
    moved_to("Pacific/Kiritimati")
    refused(send(boss, budget), 422, "budget_incomplete")
    moved_to("Pacific/Pago_Pago")
    ok(send(boss, budget))
    moved_to("Pacific/Kiritimati")
    assert read(boss, budget["id"])["expired"] is True


# revisar e duplicar


def test_a_revision_replaces_the_sent_one(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)

    revision = ok(boss.client.post(f"{URL}/{sent['id']}/revise"), 201)

    assert (revision["number"], revision["revision"], revision["status"]) == (
        sent["number"],
        2,
        "draft",
    )
    assert revision["price_total"] == sent["price_total"]
    assert [stage["name"] for stage in revision["stages"]] == ["Alvenaria", "Revestimento"]
    assert revision["stages"][0]["id"] != sent["stages"][0]["id"]
    assert revision["sent_at"] is None
    assert revision["revisions"] == [
        {"id": revision["id"], "revision": 2, "status": "draft"},
        {"id": sent["id"], "revision": 1, "status": "superseded"},
    ]
    refused(boss.client.post(f"{URL}/{sent['id']}/revise"), 409, "budget_not_revisable")
    refused(boss.client.post(f"{URL}/{revision['id']}/revise"), 409, "budget_not_revisable")


def test_two_clicks_make_one_revision(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)

    with ThreadPoolExecutor(2) as pool:
        answers = pool.map(lambda _: boss.client.post(f"{URL}/{sent['id']}/revise"), range(2))
        codes = sorted(answer.status_code for answer in answers)

    assert codes == [201, 409]


def test_an_expired_budget_can_be_revised(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    expire(owner_engine, sent["id"])

    assert read(boss, sent["id"])["expired"] is True
    revision = ok(boss.client.post(f"{URL}/{sent['id']}/revise"), 201)
    assert revision["valid_until"] is None  # a validade antiga já passou


def test_duplicating_starts_from_scratch_with_a_new_number(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)

    copy = ok(boss.client.post(f"{URL}/{sent['id']}/duplicate", json={}), 201)

    assert (copy["number"], copy["revision"], copy["status"]) == (2, 1, "draft")
    assert (copy["title"], copy["price_total"]) == (sent["title"], sent["price_total"])
    assert (copy["valid_until"], copy["revisions"]) == (
        None,
        [{"id": copy["id"], "revision": 1, "status": "draft"}],
    )
    assert read(boss, sent["id"])["status"] == "sent"


def test_duplicating_for_another_client(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    other = new_client(boss, name="Café Mirante")
    url = f"{URL}/{sent['id']}/duplicate"
    copy_id = new_id()

    copy = ok(boss.client.post(url, json={"id": copy_id, "client_id": other["id"]}), 201)

    assert copy["client"]["name"] == "Café Mirante"
    refused(boss.client.post(url, json={"id": copy_id}), 409, "already_exists")
    ok(boss.client.post(f"/api/v1/clients/{sent['client']['id']}/archive"))
    refused(boss.client.post(url, json={}), 409, "client_archived")


# lista


def test_the_list_shows_the_latest_revision_and_filters(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    marina = new_client(boss)
    cafe = new_client(boss, name="Café Mirante")
    late = sent_budget(boss, client_id=marina["id"], title="Reforma do apartamento 302")
    expire(owner_engine, late["id"])
    waiting = sent_budget(boss, client_id=cafe["id"], title="Loja da Rua das Palmeiras")
    old = sent_budget(boss, client_id=marina["id"], title="Fachada")
    newest = ok(boss.client.post(f"{URL}/{old['id']}/revise"), 201)

    def listed(**params: str) -> list[str]:
        return [row["id"] for row in ok(boss.client.get(URL, params=params))["items"]]

    assert listed() == [newest["id"], waiting["id"], late["id"]]
    assert listed(status="draft") == [newest["id"]]
    assert listed(status="sent") == [waiting["id"]]
    assert listed(status="expired") == [late["id"]]
    assert listed(status="approved") == []
    assert listed(client_id=marina["id"]) == [newest["id"], late["id"]]
    assert listed(search="palmeiras") == [waiting["id"]]
    assert listed(search="cafe") == [waiting["id"]]
    assert listed(search="1") == [late["id"]]
    row = ok(boss.client.get(URL, params={"status": "expired"}))["items"][0]
    assert row == {
        "id": late["id"],
        "number": 1,
        "revision": 1,
        "title": "Reforma do apartamento 302",
        "client_name": "Marina Costa",
        "kind": "contract",
        "project_id": None,
        "status": "sent",
        "expired": True,
        "price_total": "8200.00",
        "valid_until": "2020-01-01",
        "updated_at": row["updated_at"],
    }
    assert boss.client.get(URL, params={"status": "superseded"}).status_code == 422


def test_reading_uses_the_same_queries_however_big(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    small = reference_budget(boss)
    big = new_budget(boss)
    stages = [
        {"id": new_id(), "name": f"Etapa {n}", "items": [item(f"Item {n}", "1", "un", "10.00")]}
        for n in range(50)
    ]
    ok(save(boss, big, stages=stages, discount_amount="0.00"))

    with queries(identity_app) as few:
        read(boss, small["id"])
    with queries(identity_app) as many:
        read(boss, big["id"])
    with queries(identity_app) as listing:
        ok(boss.client.get(URL))

    assert len(few) == len(many) <= 10
    assert len(listing) <= 10


def test_sensitive_steps_are_audited(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    ok(boss.client.post(f"{URL}/{sent['id']}/revise"), 201)

    with owner_engine.connect() as connection:
        rows = connection.execute(
            text("select action from audit_log where organization_id = :o order by id"),
            {"o": boss.me["organization"]["id"]},
        )
        assert [row.action for row in rows] == ["budget.sent", "budget.revised"]


def test_the_reference_draft_has_no_total(identity_app: FastAPI, outbox: Outbox) -> None:
    """Os totais nunca vêm da tela: o corpo do PUT nem tem lugar para eles (regra 6)."""
    boss = owner(identity_app, outbox)
    body = draft(new_budget(boss))

    assert not [key for key in body if key.endswith("_total")]
    assert not [key for key in reference_stages()[0]["items"][0] if key.startswith("line_")]
