"""RF-20 a RF-22; RN-23 a RN-27, RN-33, RN-38, RN-42 e RN-44: o resultado da obra e o painel."""

import csv
import io
from typing import Any

import pytest
from fastapi import FastAPI

from tests.integration.accounts import Outbox, Person, member, owner
from tests.integration.builders import (
    in_days,
    new_client,
    new_entry,
    new_id,
    new_project,
    new_worker,
    ok,
    queries,
    reference_budget,
    refused,
    started_project,
)

Json = dict[str, Any]


def result(person: Person, project: Json) -> Json:
    found: Json = ok(person.client.get(f"/api/v1/projects/{project['id']}/result"))
    return found


def dashboard(person: Person) -> Json:
    found: Json = ok(person.client.get("/api/v1/dashboard"))
    return found


def pay(person: Person, entry: Json) -> None:
    body = {"paid_on": in_days(0), "payment_method": "pix"}
    ok(person.client.post(f"/api/v1/finance/entries/{entry['id']}/pay", json=body))


def progress(person: Person, project: Json, stage: int, value: int) -> None:
    url = f"/api/v1/projects/{project['id']}/stages/{project['stages'][stage]['id']}/progress"
    ok(person.client.patch(url, json={"progress": value}))


def worked(person: Person, project: Json, stage: int | None, days: int, rate: str) -> None:
    worker = new_worker(person, daily_rate=rate)
    for offset in range(days):
        log = {
            "worker_id": worker["id"],
            "stage_id": None if stage is None else project["stages"][stage]["id"],
            "day_fraction": "1",
        }
        body = {"project_id": project["id"], "work_date": in_days(-offset), "logs": [log]}
        ok(person.client.post("/api/v1/work-logs/batch", json=body))


def staged(person: Person, contract: str, *stages: tuple[str, str], **changes: Any) -> Json:
    """Uma obra com estas etapas: nome e custo previsto."""
    listed = [{"id": new_id(), "name": name, "planned_cost": cost} for name, cost in stages]
    return new_project(person, base_contract_amount=contract, stages=listed, **changes)


# resultado


def test_the_result_of_the_reference_project(identity_app: FastAPI, outbox: Outbox) -> None:
    """Os números do passo 5 do quickstart, conferidos à mão."""
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    alvenaria = project["stages"][0]["id"]
    bill = new_entry(boss, project_id=project["id"], stage_id=alvenaria, amount="1300.00")
    pay(boss, bill)
    income = new_entry(
        boss,
        project_id=project["id"],
        direction="receivable",
        category="contract",
        amount="8200.00",
        installments=3,
    )
    pay(boss, income)
    worked(boss, project, 0, 3, "200.00")
    progress(boss, project, 0, 40)

    found = result(boss, project)

    measured = found["progress_updated_at"]
    assert measured is not None
    assert found == {
        "contracted": "8200.00",
        "planned_cost": "6200.00",
        "committed": "1900.00",
        "paid": "1300.00",
        "open_work_logs": "600.00",
        "planned_margin": "24.39",
        "projected_margin": "24.39",
        "stages": [
            {
                "id": alvenaria,
                "planned_cost": "3200.00",
                "committed": "1900.00",
                "progress": 40,
                "progress_updated_at": measured,
                "attention": ["cost_ahead"],
                "overdue": False,
            },
            {
                "id": project["stages"][1]["id"],
                "planned_cost": "3000.00",
                "committed": "0.00",
                "progress": 0,
                "progress_updated_at": None,
                "attention": [],
                "overdue": False,
            },
        ],
        "unstaged_cost": "0.00",
        "progress_updated_at": measured,
        "received": "2733.34",
        "realized_profit": "1433.34",
        "contract_receivables_gap": "0.00",
    }


def test_closing_and_canceling_never_count_twice(identity_app: FastAPI, outbox: Outbox) -> None:
    """RN-23: diária fechada já é conta a pagar; conta cancelada não é custo."""
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    worked(boss, project, 0, 2, "300.00")
    assert result(boss, project)["committed"] == "600.00"
    seen = ok(boss.client.post("/api/v1/work-logs/closing/preview", json={"until": in_days(0)}))
    ids = [log_id for group in seen["groups"] for log_id in group["work_log_ids"]]
    body = {"work_log_ids": ids, "fingerprint": seen["fingerprint"], "due_on": in_days(3)}

    ok(boss.client.post("/api/v1/work-logs/closing", json=body), 201)

    found = result(boss, project)
    assert (found["committed"], found["open_work_logs"]) == ("600.00", "0.00")
    bill = ok(boss.client.get("/api/v1/finance/entries"))["items"][0]
    url = f"/api/v1/finance/entries/{bill['id']}/cancel"
    ok(boss.client.post(url, json={"reason": "Data errada"}))
    found = result(boss, project)
    assert (found["committed"], found["open_work_logs"]) == ("600.00", "600.00")


def test_cost_without_a_stage_is_never_hidden(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    new_entry(boss, project_id=project["id"], amount="70.00")
    worked(boss, project, None, 1, "30.00")

    found = result(boss, project)

    assert (found["unstaged_cost"], found["committed"]) == ("100.00", "100.00")


@pytest.mark.parametrize(
    ("planned", "spent", "done", "attention"),
    [
        ("1000.00", "500.00", 40, []),  # 10 pontos exatos não são "mais de 10"
        ("1000.00", "500.01", 40, ["cost_ahead"]),
        ("1000.00", "1000.00", 95, []),
        ("1000.00", "1000.01", 100, ["over_planned"]),
        ("1000.00", "1500.00", 0, ["over_planned"]),  # passar do previsto já diz tudo
        ("0.00", "0.01", 100, ["over_planned"]),
        ("0.00", None, 0, []),
    ],
)
def test_when_a_stage_asks_for_attention(
    identity_app: FastAPI,
    outbox: Outbox,
    planned: str,
    spent: str | None,
    done: int,
    attention: list[str],
) -> None:
    boss = owner(identity_app, outbox)
    project = staged(boss, "5000.00", ("Pintura", planned))
    if spent:
        stage = project["stages"][0]["id"]
        new_entry(boss, project_id=project["id"], stage_id=stage, amount=spent)
    progress(boss, project, 0, done)

    assert result(boss, project)["stages"][0]["attention"] == attention


def test_the_margin_falls_when_the_cost_passes_the_plan(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    project = staged(boss, "1000.00", ("Pintura", "600.00"))
    new_entry(boss, project_id=project["id"], amount="700.00")

    found = result(boss, project)

    assert (found["planned_margin"], found["projected_margin"]) == ("40.00", "30.00")
    empty = result(boss, new_project(boss, base_contract_amount="0.00"))
    assert (empty["planned_margin"], empty["projected_margin"]) == (None, None)


def test_the_manager_does_not_see_what_was_received(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    manager = member(identity_app, outbox, boss, "manager")
    project = started_project(boss)
    income = new_entry(
        boss, project_id=project["id"], direction="receivable", category="contract", amount="977.00"
    )
    pay(boss, income)

    answer = manager.client.get(f"/api/v1/projects/{project['id']}/result")

    assert not {"received", "realized_profit", "contract_receivables_gap"} & set(ok(answer))
    assert "977.00" not in answer.text


def test_what_was_charged_is_compared_with_the_contract(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    """RN-45: positivo é parcelado a mais; negativo é o que falta parcelar."""
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    assert result(boss, project)["contract_receivables_gap"] == "-8200.00"
    new_entry(
        boss,
        project_id=project["id"],
        direction="receivable",
        category="contract",
        amount="9266.64",
    )
    new_entry(
        boss, project_id=project["id"], direction="receivable", category="other", amount="50.00"
    )

    assert result(boss, project)["contract_receivables_gap"] == "1066.64"


# painel


def test_who_needs_attention_comes_first(identity_app: FastAPI, outbox: Outbox) -> None:
    """RN-44: atenção ou atraso, depois as demais; em cada grupo, da menor margem para a maior."""
    boss = owner(identity_app, outbox)
    calm_high = staged(boss, "1000.00", ("Pintura", "500.00"), name="Em dia, margem 50")
    calm_low = staged(boss, "1000.00", ("Pintura", "900.00"), name="Em dia, margem 10")
    no_contract = staged(boss, "0.00", ("Muro", "100.00"), name="Sem contrato")
    late = staged(boss, "1000.00", ("Forro", "700.00"), name="Atrasada", due_on=in_days(-8))
    over = staged(boss, "1000.00", ("Elétrica", "800.00"), name="Passou do previsto")
    ahead = staged(boss, "1000.00", ("Alvenaria", "600.00"), name="Custo na frente")
    done = staged(boss, "1000.00", ("Piso", "100.00"), name="Concluída", due_on=in_days(-3))
    for status in ("active", "completed"):
        url = f"/api/v1/projects/{done['id']}/status"
        ok(boss.client.post(url, json={"status": status}))
    new_entry(boss, project_id=over["id"], stage_id=over["stages"][0]["id"], amount="950.00")
    new_entry(boss, project_id=ahead["id"], stage_id=ahead["stages"][0]["id"], amount="180.00")
    progress(boss, ahead, 0, 11)

    works = dashboard(boss)["works"]

    assert [(work["name"], work["projected_margin"]) for work in works] == [
        ("Passou do previsto", "5.00"),
        ("Atrasada", "30.00"),
        ("Custo na frente", "40.00"),
        ("Em dia, margem 10", "10.00"),
        ("Em dia, margem 50", "50.00"),
        ("Sem contrato", None),
    ]
    assert [work["reasons"] for work in works[:4]] == [
        [
            {
                "kind": "over_planned",
                "stage": "Elétrica",
                "amount": "150.00",
                "points": None,
                "days": None,
            }
        ],
        [{"kind": "late", "stage": None, "amount": None, "points": None, "days": 8}],
        [{"kind": "cost_ahead", "stage": "Alvenaria", "amount": None, "points": 19, "days": None}],
        [],
    ]
    first = works[0]
    assert (first["planned_margin"], first["planned_cost"], first["committed"]) == (
        "20.00",
        "800.00",
        "950.00",
    )
    assert {calm_high["id"], calm_low["id"], no_contract["id"], late["id"]} <= {
        work["id"] for work in works
    }


def test_overdue_bills_and_the_cash_of_thirty_days(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    body = {"balance": "1000.00", "date": in_days(-10)}
    ok(boss.client.patch("/api/v1/organization/cash-opening", json=body))
    project = started_project(boss)
    pay(boss, new_entry(boss, amount="100.00"))
    new_entry(
        boss, amount="40.00", due_on=in_days(-2), description="Andaime", project_id=project["id"]
    )
    new_entry(boss, amount="60.00", due_on=in_days(-5), description="Aluguel", category="overhead")
    late = {"direction": "receivable", "category": "other"}
    new_entry(boss, amount="33.00", due_on=in_days(-1), description="Parcela atrasada", **late)
    new_entry(boss, amount="500.00", due_on=in_days(30), **late)
    new_entry(boss, amount="9999.00", due_on=in_days(31), **late)
    new_entry(boss, amount="70.00", due_on=in_days(30))
    worked(boss, project, 0, 1, "80.00")

    found = dashboard(boss)

    assert found["overdue"]["payable"]["total"] == "100.00"
    assert [
        (item["description"], item["project_name"], item["due_on"], item["amount"])
        for item in found["overdue"]["payable"]["items"]
    ] == [
        ("Aluguel", None, in_days(-5), "60.00"),
        ("Andaime", project["name"], in_days(-2), "40.00"),
    ]
    assert (
        found["overdue"]["receivable"]["count"],
        found["overdue"]["receivable"]["total"],
    ) == (1, "33.00")
    assert found["cash"] == {
        "until": in_days(30),
        "today_balance": "900.00",
        "incoming": "500.00",
        "outgoing": "170.00",
        "projected_balance": "1230.00",
        "overdue_in": "33.00",
        "canceled_projects_in": "0.00",
        "open_work_logs": "80.00",
    }


def test_the_manager_sees_no_cash_and_only_project_bills(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    manager = member(identity_app, outbox, boss, "manager")
    project = started_project(boss)
    new_entry(boss, amount="40.00", due_on=in_days(-2), project_id=project["id"])
    new_entry(boss, amount="61.00", due_on=in_days(-2), category="overhead")
    new_entry(boss, amount="62.00", due_on=in_days(-2), direction="receivable", category="other")

    answer = manager.client.get("/api/v1/dashboard")

    found = ok(answer)
    assert (found["cash"], found["overdue"]["receivable"]) == (None, None)
    assert found["overdue"]["payable"]["total"] == "40.00"
    assert "61.00" not in answer.text
    assert "62.00" not in answer.text
    field = member(identity_app, outbox, boss, "field")
    refused(field.client.get("/api/v1/dashboard"), 403, "forbidden")
    refused(field.client.get(f"/api/v1/projects/{project['id']}/result"), 403, "forbidden")


def test_the_dashboard_uses_few_queries(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    new_entry(boss, project_id=project["id"], due_on=in_days(-1))
    with queries(identity_app) as one:
        dashboard(boss)
    for index in range(12):
        other = staged(boss, "100.00", ("A", "10.00"), ("B", "10.00"), name=f"Obra {index}")
        new_entry(boss, project_id=other["id"], due_on=in_days(-1))
    with queries(identity_app) as many:
        found = dashboard(boss)
    assert len(one) == len(many) <= 10
    payable = found["overdue"]["payable"]
    assert (payable["count"], len(payable["items"]), payable["total"]) == (13, 5, "6500.00")
    with queries(identity_app) as single:
        result(boss, project)
    assert len(single) <= 10


# planilhas


def table(answer: Any) -> list[Json]:
    assert answer.status_code == 200
    lines = list(csv.reader(io.StringIO(answer.content.decode("utf-8-sig")), delimiter=";"))
    return [dict(zip(lines[0], line, strict=True)) for line in lines[1:]]


def test_clients_and_budgets_are_exported(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    new_client(boss, name="+Café Mirante", email="cafe@exemplo.com", phone="(11) 0000-0000")
    reference_budget(boss)

    clients = table(boss.client.get("/api/v1/exports/clients.csv"))
    budgets = table(boss.client.get("/api/v1/exports/budgets.csv"))

    assert [client["Nome"] for client in clients] == ["'+Café Mirante", "Marina Costa"]
    assert clients[0]["E-mail"] == "cafe@exemplo.com"
    assert (budgets[0]["Obra"], budgets[0]["Cliente"], budgets[0]["Total"]) == (
        "Reforma do apartamento 302",
        "Marina Costa",
        "8200,00",
    )
    assert (budgets[0]["Tipo"], budgets[0]["Situação"], budgets[0]["Margem efetiva (%)"]) == (
        "Orçamento",
        "Rascunho",
        "24,39",
    )
