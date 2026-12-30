"""RF-14 e RF-38; RN-10, RN-11, RN-31 e RN-45: o contrato só muda por aditivo aprovado."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi import FastAPI

from tests.integration.accounts import Outbox, Person, browser, owner
from tests.integration.builders import (
    approved_budget,
    draft,
    fields,
    item,
    new_client,
    new_id,
    new_project,
    ok,
    refused,
    send,
    started_project,
)

URL = "/api/v1/projects"
BUDGETS = "/api/v1/budgets"


def addendum(person: Person, project: dict[str, Any], kind: str, **changes: Any) -> Any:
    body = {"kind": kind, "title": "Troca do piso"} | changes
    return person.client.post(f"{URL}/{project['id']}/addenda", json=body)


def filled(
    person: Person, budget: dict[str, Any], stages: list[dict[str, Any]], **changes: Any
) -> Any:
    body = draft(budget, stages=stages, discount_amount="0.00", valid_until="2099-01-01", **changes)
    return person.client.put(f"{BUDGETS}/{budget['id']}", json=body)


def stage(name: str, *items: dict[str, Any], target: str | None = None) -> dict[str, Any]:
    found = {"id": new_id(), "name": name, "items": list(items)}
    return found | ({"target_stage_id": target} if target else {})


def accept(person: Person, budget: dict[str, Any]) -> Any:
    return person.client.post(
        f"{BUDGETS}/{budget['id']}/decision", json={"decision": "approved", "name": "Marina Costa"}
    )


def suppression(person: Person, project: dict[str, Any], quantity: str = "20") -> dict[str, Any]:
    """Suprimir material de R$ 40,00 da etapa B (quickstart.md, passo 7), já enviada."""
    made = ok(addendum(person, project, "suppression"), 201)
    line = item("Porcelanato", quantity, "m²", "40.00")
    lines = [stage("Revestimento", line, target=project["stages"][1]["id"])]
    sent: dict[str, Any] = ok(send(person, ok(filled(person, made, lines))))
    return sent


def read(person: Person, project: dict[str, Any]) -> dict[str, Any]:
    return ok(person.client.get(f"{URL}/{project['id']}"))


def test_an_approved_addition_grows_contract_and_stages(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    made = ok(addendum(boss, project, "addition"), 201)
    assert (made["kind"], made["number"], made["client"]["id"]) == (
        "addition",
        2,
        project["client"]["id"],
    )
    assert made["project"]["id"] == project["id"]
    piso = stage("Piso novo", item("Piso", "10", "m²", "100.00"))
    sent = ok(send(boss, ok(filled(boss, made, [piso]))))
    assert read(boss, project)["contracted"] == "8200.00"  # RN-31: pedido não muda o contrato

    ok(accept(boss, sent))

    now = read(boss, project)
    assert (now["contracted"], now["planned_cost"]) == ("9533.30", "7200.00")
    assert [(s["name"], s["planned_cost"]) for s in now["stages"]] == [
        ("Alvenaria", "3200.00"),
        ("Revestimento", "3000.00"),
        ("Piso novo", "1000.00"),
    ]


def test_an_approved_suppression_shrinks_both(identity_app: FastAPI, outbox: Outbox) -> None:
    """Os números do passo 7 do cenário de referência."""
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    sent = suppression(boss, project)
    assert sent["price_total"] == "1066.64"

    ok(accept(boss, sent))

    now = read(boss, project)
    assert (now["contracted"], now["planned_cost"]) == ("7133.36", "5400.00")
    assert now["stages"][1]["planned_cost"] == "2200.00"
    assert now["planned_margin"] == "24.30"
    assert len(now["stages"]) == 2


def test_the_client_sees_what_the_suppression_is(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    sent = suppression(boss, started_project(boss))
    url = ok(boss.client.get(f"{BUDGETS}/{sent['id']}/share-link"))["url"]

    seen = ok(
        browser(identity_app).post("/api/v1/public/budgets", json={"token": url.split("#")[1]})
    )

    assert (seen["kind"], seen["price_total"]) == ("suppression", "1066.64")
    assert "target_stage_id" not in str(seen)


@pytest.mark.parametrize("quantity", ["76", "150"])
def test_a_suppression_never_leaves_anything_negative(
    identity_app: FastAPI, outbox: Outbox, quantity: str
) -> None:
    """76 m² passam do previsto da etapa (3.000,00); 150 m² passam também do contratado."""
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    sent = suppression(boss, project, quantity)

    refused(accept(boss, sent), 409, "suppression_exceeds")

    assert read(boss, project)["planned_cost"] == "6200.00"
    assert ok(boss.client.get(f"{BUDGETS}/{sent['id']}"))["status"] == "sent"


def test_the_contract_never_gets_negative(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    target = new_id()
    project = new_project(
        boss,
        base_contract_amount="500.00",
        stages=[{"id": target, "name": "Pintura", "planned_cost": "5000.00"}],
    )
    made = ok(addendum(boss, project, "suppression"), 201)
    lines = [stage("Pintura", item("Tinta", "1", "un", "501.00"), target=target)]
    sent = ok(send(boss, ok(filled(boss, made, lines, markup_percent="0.00"))))

    refused(accept(boss, sent), 409, "suppression_exceeds")


def test_the_base_stays_above_what_was_suppressed(identity_app: FastAPI, outbox: Outbox) -> None:
    """RN-45: o contrato não fica negativo nem quando alguém corrige o valor de base."""
    boss = owner(identity_app, outbox)
    target = new_id()
    planned = [{"id": target, "name": "Pintura", "planned_cost": "1000.00"}]
    project = new_project(boss, stages=planned)
    made = ok(addendum(boss, project, "suppression"), 201)
    lines = [stage("Pintura", item("Tinta", "1", "un", "800.00"), target=target)]
    ok(accept(boss, ok(send(boss, ok(filled(boss, made, lines, markup_percent="0.00"))))))
    url = f"{URL}/{project['id']}"

    answer = boss.client.patch(url, json={"base_contract_amount": "799.99"})
    assert fields(answer) == ["base_contract_amount"]
    assert answer.json()["errors"][0]["code"] == "below_suppressed"
    assert read(boss, project)["contracted"] == "200.00"
    changed = ok(boss.client.patch(url, json={"base_contract_amount": "800.00"}))
    assert changed["contracted"] == "0.00"


def test_stages_that_came_from_addenda_never_lock_the_list(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    """O limite de 50 é para quem acrescenta à mão: o aditivo aceito não pode travar a obra."""
    boss = owner(identity_app, outbox)
    project = new_project(boss, stages=[{"id": new_id(), "name": f"E{n}"} for n in range(50)])
    made = ok(addendum(boss, project, "addition"), 201)
    line = item("Piso", "1", "m²", "10.00")
    ok(accept(boss, ok(send(boss, ok(filled(boss, made, [stage("Piso novo", line)]))))))
    names = [{"id": s["id"], "name": s["name"]} for s in read(boss, project)["stages"]]
    assert len(names) == 51
    url = f"{URL}/{project['id']}/stages"

    names[0]["name"] = "Demolição"
    assert ok(boss.client.put(url, json={"stages": names}))["stages"][0]["name"] == "Demolição"
    more = [*names, {"id": new_id(), "name": "Limpeza"}]
    assert fields(boss.client.put(url, json={"stages": more})) == ["stages"]
    traded = [*names[1:], {"id": new_id(), "name": "Limpeza"}]
    assert len(ok(boss.client.put(url, json={"stages": traded}))["stages"]) == 51


def test_every_suppressed_stage_points_at_the_project(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    project, other = started_project(boss), started_project(boss)
    made = ok(addendum(boss, project, "suppression"), 201)
    line = item("Porcelanato", "1", "m²", "40.00")

    saved = ok(filled(boss, made, [stage("Revestimento", line)]))  # rascunho pode esperar
    body = refused(send(boss, saved), 422, "budget_incomplete")
    assert body["errors"] == [{"field": "stages.0.target_stage_id", "code": "missing"}]
    foreign = stage("Revestimento", line, target=other["stages"][0]["id"])
    assert fields(filled(boss, saved, [foreign])) == ["stages.0.target_stage_id"]
    addition = ok(addendum(boss, project, "addition"), 201)
    useless = stage("Piso", line, target=project["stages"][0]["id"])
    assert fields(filled(boss, addition, [useless])) == ["stages.0.target_stage_id"]


def test_a_closed_project_takes_no_addendum(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    sent = suppression(boss, project)
    token = ok(boss.client.get(f"{BUDGETS}/{sent['id']}/share-link"))["url"].split("#")[1]
    ok(boss.client.post(f"{URL}/{project['id']}/status", json={"status": "canceled"}))

    refused(addendum(boss, project, "addition"), 409, "project_closed")
    refused(accept(boss, sent), 409, "project_closed")
    visitor = browser(identity_app)
    answer = {"token": token, "decision": "approved", "name": "Marina", "revision": 1}
    refused(visitor.post("/api/v1/public/budgets/decision", json=answer), 409, "project_closed")
    seen = ok(visitor.post("/api/v1/public/budgets", json={"token": token}))
    assert seen["situation"] == "closed"
    # recusar ainda é possível: não muda a obra
    ok(visitor.post("/api/v1/public/budgets/decision", json=answer | {"decision": "rejected"}))


def test_accepting_and_canceling_at_once_never_disagree(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    for _ in range(4):
        project = started_project(boss)
        sent = suppression(boss, project)
        with ThreadPoolExecutor(2) as pool:
            accepted = pool.submit(accept, boss, sent)
            canceled = pool.submit(
                boss.client.post, f"{URL}/{project['id']}/status", json={"status": "canceled"}
            )
        assert canceled.result().status_code == 200
        shrunk = read(boss, project)["planned_cost"] == "5400.00"
        assert shrunk == (accepted.result().status_code == 200)


def test_an_addendum_keeps_its_client(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    made = ok(addendum(boss, started_project(boss), "addition"), 201)
    other = new_client(boss, name="Café Mirante")

    assert fields(filled(boss, made, [], client_id=other["id"])) == ["client_id"]


def test_a_request_becomes_an_addendum_and_is_done_when_accepted(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    project, other = started_project(boss), started_project(boss)
    url = f"{URL}/{project['id']}/change-requests"
    wanted = ok(
        boss.client.post(url, json={"description": "Trocar o piso", "requested_on": "2026-12-20"}),
        201,
    )
    refused(addendum(boss, other, "addition", change_request_id=wanted["id"]), 404, "not_found")

    made = ok(addendum(boss, project, "addition", change_request_id=wanted["id"]), 201)
    assert made["change_request_id"] == wanted["id"]
    sent = ok(send(boss, ok(filled(boss, made, [stage("P", item("Piso", "1", "m²", "9.00"))]))))
    assert ok(boss.client.get(url))["items"][0]["status"] == "open"
    ok(accept(boss, sent))

    assert ok(boss.client.get(url))["items"][0]["status"] == "done"


def test_revising_and_duplicating_an_addendum(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    sent = suppression(boss, project)

    revision = ok(boss.client.post(f"{BUDGETS}/{sent['id']}/revise"), 201)
    assert (revision["kind"], revision["project"]["id"]) == ("suppression", project["id"])
    assert revision["stages"][0]["target_stage_id"] == project["stages"][1]["id"]

    copy = ok(boss.client.post(f"{BUDGETS}/{sent['id']}/duplicate", json={}), 201)
    assert (copy["kind"], copy["project"]) == ("contract", None)  # RF-07: sem vínculo com obra
    assert copy["stages"][0]["target_stage_id"] is None
    refused(
        boss.client.post(f"{BUDGETS}/{sent['id']}/start-project", json={}), 409, "budget_not_ready"
    )


def test_a_suppressed_stage_cannot_be_removed(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    target = new_id()
    project = new_project(
        boss,
        base_contract_amount="900.00",
        stages=[{"id": target, "name": "Pintura", "planned_cost": "500.00"}],
    )
    made = ok(addendum(boss, project, "suppression"), 201)
    ok(filled(boss, made, [stage("Pintura", item("Tinta", "1", "un", "10.00"), target=target)]))

    refused(
        boss.client.put(f"{URL}/{project['id']}/stages", json={"stages": []}), 409, "stage_in_use"
    )


def test_addenda_are_listed_by_project(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    made = ok(addendum(boss, project, "addition"), 201)
    approved_budget(boss)

    rows = ok(boss.client.get(BUDGETS, params={"project_id": project["id"]}))["items"]

    assert [(row["id"], row["kind"], row["project_id"]) for row in rows][0] == (
        made["id"],
        "addition",
        project["id"],
    )
    assert [row["kind"] for row in rows] == ["addition", "contract"]
