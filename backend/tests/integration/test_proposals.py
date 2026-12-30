"""RF-09, RF-10, RF-24 e RF-37: o link público, a decisão e os avisos (SEC-10, SEC-22, SEC-24)."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.integration.accounts import Outbox, Person, browser, member, membership_id, owner
from tests.integration.builders import (
    fields,
    new_budget,
    ok,
    queries,
    refused,
    sent_budget,
)

URL = "/api/v1/budgets"
VIEW = "/api/v1/public/budgets"
DECIDE = "/api/v1/public/budgets/decision"


def token_of(person: Person, budget_id: str) -> str:
    url = ok(person.client.get(f"{URL}/{budget_id}/share-link"))["url"]
    origin, token = url.split("#")
    assert origin == "http://localhost:5173/proposta"
    return str(token)


def view(app: FastAPI, token: str) -> Any:
    return browser(app).post(VIEW, json={"token": token})


def decide(visitor: TestClient, link: str, **changes: Any) -> Any:
    body = {"token": link, "decision": "approved", "name": "Marina Costa", "revision": 1}
    return visitor.post(DECIDE, json=body | changes)


def expire(engine: Engine, budget_id: str) -> None:
    with engine.begin() as connection:
        connection.execute(
            text("update budgets set valid_until = '2020-01-01' where id = :id"), {"id": budget_id}
        )


def keys(value: Any) -> set[str]:
    if isinstance(value, dict):
        return set(value) | {key for item in value.values() for key in keys(item)}
    if isinstance(value, list):
        return {key for item in value for key in keys(item)}
    return set()


# o link e o que ele mostra


def test_the_link_opens_without_an_account(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    boss.client.patch(
        "/api/v1/organization", json={"phone": "(11) 0000-0000", "email": "contato@exemplo.com"}
    )
    sent = sent_budget(boss)

    proposal = ok(view(identity_app, token_of(boss, sent["id"])))

    assert proposal == {
        "company": {
            "name": "Reformas Souza",
            "phone": "(11) 0000-0000",
            "email": "contato@exemplo.com",
        },
        "kind": "contract",
        "number": 1,
        "revision": 1,
        "title": "Reforma do apartamento 302",
        "client_name": "Marina Costa",
        "sent_at": sent["sent_at"],
        "valid_until": sent["valid_until"],
        "terms": None,
        "stages": [
            {
                "name": "Alvenaria",
                "price": "4266.56",
                "items": [
                    {
                        "description": "Blocos de concreto",
                        "quantity": "100",
                        "unit": "un",
                        "price": "1599.96",
                    },
                    {
                        "description": "Pedreiro",
                        "quantity": "10",
                        "unit": "diárias",
                        "price": "2666.60",
                    },
                ],
            },
            {
                "name": "Revestimento",
                "price": "3999.90",
                "items": [
                    {
                        "description": "Porcelanato",
                        "quantity": "50",
                        "unit": "m²",
                        "price": "2666.60",
                    },
                    {
                        "description": "Azulejista",
                        "quantity": "4",
                        "unit": "diárias",
                        "price": "1333.30",
                    },
                ],
            },
        ],
        "items_total": "8266.46",
        "discount_amount": "66.46",
        "price_total": "8200.00",
        "situation": "open",
        "decided_by_name": None,
        "decided_at": None,
    }


def test_no_answer_to_the_client_has_cost_or_margin(identity_app: FastAPI, outbox: Outbox) -> None:
    """RN-08: nem com outro nome. Os valores de custo do cenário também não aparecem."""
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    token = token_of(boss, sent["id"])
    answers = [
        view(identity_app, token),
        decide(browser(identity_app), token, note="Podem começar"),
        view(identity_app, token),
    ]

    for answer in answers:
        found = keys(ok(answer))
        assert not [key for key in found if any(w in key for w in ("cost", "markup", "margin"))]
        for hidden in ("6200.00", "1200.00", "33.33", "24.39", "Podem começar", sent["id"]):
            assert hidden not in answer.text


def test_the_database_keeps_only_the_hash(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    first, second = sent_budget(boss), sent_budget(boss)
    token = token_of(boss, first["id"])

    assert token == token_of(boss, first["id"])
    assert token != token_of(boss, second["id"])
    assert len(token) >= 43
    with owner_engine.connect() as connection:
        row = connection.execute(
            text("select b::text as everything from budgets b where id = :id"), {"id": first["id"]}
        ).one()
    assert token not in row.everything


def test_a_draft_has_no_link(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)

    refused(boss.client.get(f"{URL}/{new_budget(boss)['id']}/share-link"), 409, "budget_not_sent")


@pytest.mark.parametrize("token", ["x" * 43, "0" * 100])
def test_a_wrong_link_is_not_found(identity_app: FastAPI, token: str) -> None:
    refused(view(identity_app, token), 404, "invalid_token")
    refused(decide(browser(identity_app), token), 404, "invalid_token")


def test_opening_the_link_uses_few_queries(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    token = token_of(boss, sent_budget(boss)["id"])

    with queries(identity_app) as seen:
        ok(view(identity_app, token))

    assert len([statement for statement in seen if "auth_throttle" not in statement]) <= 10


# decidir pelo link


def test_the_client_accepts(identity_app: FastAPI, outbox: Outbox, owner_engine: Engine) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    token = token_of(boss, sent["id"])

    accepted = ok(decide(browser(identity_app), token, name="  Marina Costa "))

    assert (accepted["situation"], accepted["decided_by_name"]) == ("approved", "Marina Costa")
    assert accepted["decided_at"]
    seen = ok(boss.client.get(f"{URL}/{sent['id']}"))
    assert seen["status"] == "approved"
    assert seen["decision"] == {
        "name": "Marina Costa",
        "at": seen["decision"]["at"],
        "via": "public_link",
        "note": None,
        "notified": True,
    }
    refused(decide(browser(identity_app), token), 409, "budget_decided")
    refused(boss.client.post(f"{URL}/{sent['id']}/revise"), 409, "budget_not_revisable")
    with owner_engine.connect() as connection:
        rows = connection.execute(
            text(
                "select action, actor_user_id, details from audit_log "
                "where entity_id = :id order by id"
            ),
            {"id": sent["id"]},
        ).all()
    assert [row.action for row in rows] == ["budget.sent", "budget.approved"]
    assert (rows[1].actor_user_id, rows[1].details) == (None, {"via": "public_link"})


def test_two_clicks_accept_once(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    token = token_of(boss, sent_budget(boss)["id"])

    with ThreadPoolExecutor(4) as pool:
        answers = pool.map(lambda _: decide(browser(identity_app), token), range(4))
        codes = sorted(answer.status_code for answer in answers)

    assert codes == [200, 409, 409, 409]
    assert len([m for m in outbox.messages if m.to == boss.email and "aceitou" in m.text]) == 1


def test_the_reason_of_a_refusal_is_for_the_team_only(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    token = token_of(boss, sent["id"])

    answer = decide(browser(identity_app), token, decision="rejected", note="Ficou caro.")

    assert ok(answer)["situation"] == "rejected"
    assert "caro" not in answer.text
    seen = ok(boss.client.get(f"{URL}/{sent['id']}"))
    assert (seen["status"], seen["decision"]["note"]) == ("rejected", "Ficou caro.")
    ok(boss.client.post(f"{URL}/{sent['id']}/revise"), 201)


def test_an_expired_proposal_only_shows_who_to_call(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    token = token_of(boss, sent["id"])
    expire(owner_engine, sent["id"])

    assert ok(view(identity_app, token))["situation"] == "expired"
    refused(decide(browser(identity_app), token), 409, "budget_expired")
    url = f"{URL}/{sent['id']}/decision"
    refused(
        boss.client.post(url, json={"decision": "approved", "name": "Marina"}),
        409,
        "budget_expired",
    )
    # recusar o que venceu só registra o que já aconteceu
    ok(boss.client.post(url, json={"decision": "rejected", "name": "Marina"}))


def test_the_old_link_says_there_is_a_new_version(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    token = token_of(boss, sent["id"])
    ok(boss.client.post(f"{URL}/{sent['id']}/revise"), 201)

    assert ok(view(identity_app, token))["situation"] == "superseded"
    refused(decide(browser(identity_app), token), 409, "budget_superseded")


def test_deciding_on_another_revision_is_refused(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    token = token_of(boss, sent_budget(boss)["id"])

    refused(decide(browser(identity_app), token, revision=2), 409, "stale_version")


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"name": "M"}, "name"),
        ({"name": "a" * 161}, "name"),
        ({"name": "a" * 10_000}, "name"),
        ({"name": "Mar\x00ina"}, "name"),
        ({"note": "a" * 1001}, "note"),
        ({"decision": "maybe"}, "decision"),
        ({"token": "curto"}, "token"),
        ({"price_total": "1.00"}, "price_total"),
    ],
)
def test_bad_decisions_point_at_the_field(
    identity_app: FastAPI, outbox: Outbox, changes: dict[str, Any], field: str
) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)

    answer = decide(browser(identity_app), token_of(boss, sent["id"]), **changes)

    assert fields(answer) == [field]
    assert ok(boss.client.get(f"{URL}/{sent['id']}"))["status"] == "sent"


def test_guessing_is_limited_by_address(identity_app: FastAPI) -> None:
    visitor = browser(identity_app)
    for _ in range(10):
        refused(decide(visitor, "x" * 43), 404, "invalid_token")

    refused(decide(visitor, "x" * 43), 429, "too_many_attempts")


# decidir pela equipe


def test_the_team_registers_an_answer_from_outside(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    manager = member(identity_app, outbox, boss, "manager")
    sent = sent_budget(boss)

    decided = ok(
        manager.client.post(
            f"{URL}/{sent['id']}/decision",
            json={"decision": "approved", "name": "Marina Costa", "note": "Por telefone"},
        )
    )

    assert decided["status"] == "approved"
    assert decided["decision"]["via"] == "internal"
    assert decided["decision"]["notified"] is None  # quem registrou já sabe
    assert not [message for message in outbox.messages if "aceitou" in message.text]
    with owner_engine.connect() as connection:
        details = connection.execute(
            text("select details from audit_log where action = 'budget.approved' and entity_id=:i"),
            {"i": sent["id"]},
        ).scalar_one()
    assert details == {"via": "internal"}


# avisos por e-mail


def test_who_sent_the_proposal_is_told(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    manager = member(identity_app, outbox, boss, "manager")
    sent = sent_budget(manager, title="Reforma\ndo apartamento 302")

    ok(decide(browser(identity_app), token_of(boss, sent["id"])))

    message = outbox.last(manager.email)
    assert "\n" not in message.subject
    assert "Marina Costa aceitou" in message.text
    assert "R$ 8.200,00" in message.text
    assert f"http://localhost:5173/orcamentos/{sent['id']}" in message.text


def test_the_owner_is_told_when_who_sent_it_left(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    manager = member(identity_app, outbox, boss, "manager")
    sent = sent_budget(manager)
    target = membership_id(boss, manager.email)
    ok(boss.client.patch(f"/api/v1/members/{target}", json={"disabled": True}))

    ok(decide(browser(identity_app), token_of(boss, sent["id"])))

    assert "aceitou" in outbox.last(boss.email).text


def test_the_field_is_never_told_the_price(identity_app: FastAPI, outbox: Outbox) -> None:
    """Quem enviou virou Campo: o aviso tem o valor da proposta e vai para o proprietário."""
    boss = owner(identity_app, outbox)
    manager = member(identity_app, outbox, boss, "manager")
    sent = sent_budget(manager)
    target = membership_id(boss, manager.email)
    ok(boss.client.patch(f"/api/v1/members/{target}", json={"role": "field"}))

    ok(decide(browser(identity_app), token_of(boss, sent["id"])))

    assert "aceitou" in outbox.last(boss.email).text
    assert not [m for m in outbox.messages if m.to == manager.email and "aceitou" in m.text]


def test_the_notice_goes_out_only_after_the_decision_is_kept(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    seen = []

    def look(_: Any) -> None:
        with owner_engine.connect() as connection:
            seen.append(
                connection.execute(
                    text("select status from budgets where id = :id"), {"id": sent["id"]}
                ).scalar_one()
            )

    outbox.on_send = look
    ok(decide(browser(identity_app), token_of(boss, sent["id"])))

    assert seen == ["approved"]


def test_a_failed_notice_never_undoes_the_decision(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    url = f"{URL}/{sent['id']}"
    refused(boss.client.post(f"{url}/notify-decision"), 409, "nothing_to_notify")
    outbox.works = False
    ok(decide(browser(identity_app), token_of(boss, sent["id"])))

    failed = ok(boss.client.get(url))
    assert (failed["status"], failed["decision"]["notified"]) == ("approved", False)

    outbox.works = True
    assert boss.client.post(f"{url}/notify-decision").status_code == 202
    assert ok(boss.client.get(url))["decision"]["notified"] is True
    refused(boss.client.post(f"{url}/notify-decision"), 409, "nothing_to_notify")


# a proposta por e-mail


def test_the_proposal_goes_to_the_client_by_email(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    ok(boss.client.patch("/api/v1/organization", json={"email": "contato@exemplo.com"}))
    client = ok(
        boss.client.post(
            "/api/v1/clients", json={"name": "Marina Costa", "email": "marina@exemplo.com"}
        ),
        201,
    )
    sent = sent_budget(boss, client_id=client["id"])
    assert sent["email_sent_at"] is None

    forged = {"Host": "site-falso.com"}
    assert boss.client.post(f"{URL}/{sent['id']}/send-email", headers=forged).status_code == 202

    message = outbox.last("marina@exemplo.com")
    assert message.reply_to == "contato@exemplo.com"
    assert "Reformas Souza" in message.subject
    assert f"http://localhost:5173/proposta#{token_of(boss, sent['id'])}" in message.text
    assert "site-falso" not in message.text
    assert ok(boss.client.get(f"{URL}/{sent['id']}"))["email_sent_at"]


def test_an_email_that_did_not_go_out_leaves_no_date(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    client = ok(
        boss.client.post("/api/v1/clients", json={"name": "Ana", "email": "ana@exemplo.com"}), 201
    )
    sent = sent_budget(boss, client_id=client["id"])
    outbox.works = False

    assert boss.client.post(f"{URL}/{sent['id']}/send-email").status_code == 202

    assert ok(boss.client.get(f"{URL}/{sent['id']}"))["email_sent_at"] is None


def test_only_an_open_proposal_is_emailed(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    sent = sent_budget(boss)
    url = f"{URL}/{sent['id']}/send-email"
    refused(boss.client.post(url), 409, "client_without_email")
    ok(
        boss.client.patch(
            f"/api/v1/clients/{sent['client']['id']}", json={"email": "marina@exemplo.com"}
        )
    )
    draft = new_budget(boss)
    refused(boss.client.post(f"{URL}/{draft['id']}/send-email"), 409, "budget_not_open")
    ok(decide(browser(identity_app), token_of(boss, sent["id"])))
    refused(boss.client.post(url), 409, "budget_not_open")


def test_a_company_has_a_daily_quota_of_emails(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    client = ok(
        boss.client.post("/api/v1/clients", json={"name": "Ana", "email": "ana@exemplo.com"}), 201
    )
    sent = sent_budget(boss, client_id=client["id"])
    url = f"{URL}/{sent['id']}/send-email"
    for _ in range(20):
        assert boss.client.post(url).status_code == 202

    refused(boss.client.post(url), 429, "email_quota")
    # copiar o link continua possível
    assert token_of(boss, sent["id"])
