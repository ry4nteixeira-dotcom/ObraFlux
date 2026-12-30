"""RF-15, RF-16, RF-36 e a parte financeira do RF-22; RN-15 a RN-19 e RN-40."""

import csv
import io
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import Engine, text

from tests.integration.accounts import Outbox, Person, member, owner
from tests.integration.builders import (
    approved_budget,
    draft,
    fields,
    in_days,
    item,
    new_entry,
    new_id,
    new_project,
    ok,
    queries,
    refused,
    send,
    sent_budget,
    started_project,
)

URL = "/api/v1/finance/entries"


def read(person: Person, entry: dict[str, Any]) -> dict[str, Any]:
    return ok(person.client.get(f"{URL}/{entry['id']}"))


def act(person: Person, entry: dict[str, Any], action: str, **body: Any) -> Any:
    return person.client.post(f"{URL}/{entry['id']}/{action}", json=body)


def pay(person: Person, entry: dict[str, Any], **changes: Any) -> Any:
    return act(person, entry, "pay", **({"paid_on": in_days(0), "payment_method": "pix"} | changes))


def listed(person: Person, **params: Any) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = ok(person.client.get(URL, params=params))["items"]
    return items


# lançar


def test_a_bill_of_a_project_stage(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    stage = project["stages"][0]

    entry = new_entry(
        boss,
        project_id=project["id"],
        stage_id=stage["id"],
        description="Material de alvenaria",
        counterparty="Depósito São Jorge",
        amount="1300.00",
        due_on=in_days(5),
    )

    assert entry == {
        "id": entry["id"],
        "direction": "payable",
        "origin": "manual",
        "project": {"id": project["id"], "name": project["name"], "status": "planned"},
        "stage": {"id": stage["id"], "name": "Alvenaria"},
        "category": "material",
        "description": "Material de alvenaria",
        "counterparty": "Depósito São Jorge",
        "amount": "1300.00",
        "issued_on": in_days(0),
        "due_on": in_days(5),
        "status": "open",
        "paid_on": None,
        "payment_method": None,
        "installment_no": None,
        "installment_count": None,
        "cancel_reason": None,
    }
    assert read(boss, entry) == entry


def test_installments_always_add_up(identity_app: FastAPI, outbox: Outbox) -> None:
    """RN-16, e o último dia do mês quando o dia não existe."""
    boss = owner(identity_app, outbox)
    body = {
        "id": new_id(),
        "direction": "payable",
        "category": "overhead",
        "description": "Aluguel do galpão",
        "amount": "100.00",
        "due_on": "2027-01-31",
        "installments": 3,
    }

    entries = ok(boss.client.post(URL, json=body), 201)["entries"]

    assert [(e["installment_no"], e["amount"], e["due_on"]) for e in entries] == [
        (1, "33.34", "2027-01-31"),
        (2, "33.33", "2027-02-28"),
        (3, "33.33", "2027-03-31"),
    ]
    assert {e["installment_count"] for e in entries} == {3}
    # repetir o envio não duplica nenhuma das três
    refused(boss.client.post(URL, json=body), 409, "already_exists")
    assert len(listed(boss)) == 3


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"amount": "0.00"}, "amount"),
        ({"amount": 10}, "amount"),
        ({"amount": "1000000000.00"}, "amount"),
        ({"description": "a"}, "description"),
        ({"description": "a" * 201}, "description"),
        ({"counterparty": "a" * 161}, "counterparty"),
        ({"category": "contract"}, "category"),
        ({"category": "gasolina"}, "category"),
        ({"direction": "both"}, "direction"),
        ({"due_on": "2101-01-01"}, "due_on"),
        ({"installments": 0}, "installments"),
        ({"installments": 61}, "installments"),
        ({"amount": "0.02", "installments": 3}, "installments"),
        ({"paid_on": "2026-12-01"}, "paid_on"),
        ({"origin": "closing"}, "origin"),
    ],
)
def test_bad_entries_point_at_the_field(
    identity_app: FastAPI, outbox: Outbox, changes: dict[str, Any], field: str
) -> None:
    boss = owner(identity_app, outbox)
    body = {
        "direction": "payable",
        "category": "material",
        "description": "Cimento",
        "amount": "10.00",
        "due_on": "2027-01-10",
    } | changes

    assert fields(boss.client.post(URL, json=body)) == [field]


def test_the_stage_belongs_to_the_project(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project, other = started_project(boss), started_project(boss)
    body = {
        "direction": "payable",
        "category": "material",
        "description": "Cimento",
        "amount": "10.00",
        "due_on": "2027-01-10",
        "stage_id": other["stages"][0]["id"],
    }

    assert fields(boss.client.post(URL, json=body)) == ["stage_id"]
    with_project = body | {"project_id": project["id"]}
    assert fields(boss.client.post(URL, json=with_project)) == ["stage_id"]
    refused(
        boss.client.post(URL, json=body | {"project_id": new_id(), "stage_id": None}),
        404,
        "not_found",
    )


def test_moving_a_bill_rechecks_the_stage_it_already_had(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    """A etapa repetida no pedido continua sendo da obra antiga (RNF-11: 422, nunca 500)."""
    boss = owner(identity_app, outbox)
    project, other = started_project(boss), started_project(boss)
    stage = project["stages"][0]["id"]
    bill = new_entry(boss, project_id=project["id"], stage_id=stage)

    for target in (other["id"], None):
        answer = boss.client.patch(
            f"{URL}/{bill['id']}", json={"project_id": target, "stage_id": stage}
        )
        assert fields(answer) == ["stage_id"]
    assert read(boss, bill)["project"]["id"] == project["id"]


def test_a_closed_project_takes_no_new_entry(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = new_project(boss)
    before = new_entry(boss, project_id=project["id"])
    loose = new_entry(boss)
    for status in ("active", "completed"):
        ok(boss.client.post(f"/api/v1/projects/{project['id']}/status", json={"status": status}))

    body = {
        "direction": "payable",
        "category": "material",
        "description": "Cimento",
        "amount": "10.00",
        "due_on": "2027-01-10",
        "project_id": project["id"],
    }
    refused(boss.client.post(URL, json=body), 409, "project_closed")
    refused(
        boss.client.patch(f"{URL}/{loose['id']}", json={"project_id": project["id"]}),
        409,
        "project_closed",
    )
    # o que já estava lá ainda se paga e se corrige
    ok(boss.client.patch(f"{URL}/{before['id']}", json={"due_on": in_days(9)}))
    ok(pay(boss, before))


# editar


def test_an_open_entry_changes_and_a_paid_one_does_not(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    entry = new_entry(boss, project_id=project["id"])
    url = f"{URL}/{entry['id']}"

    changed = ok(
        boss.client.patch(url, json={"amount": "900.00", "stage_id": project["stages"][1]["id"]})
    )
    assert (changed["amount"], changed["stage"]["name"]) == ("900.00", "Revestimento")
    # trocar de obra solta a etapa, que era da outra
    moved = ok(boss.client.patch(url, json={"project_id": started_project(boss)["id"]}))
    assert moved["stage"] is None

    ok(pay(boss, entry))
    for change in (
        {"amount": "901.00"},
        {"category": "labor"},
        {"project_id": None},
    ):  # RN-18
        refused(boss.client.patch(url, json=change), 409, "entry_paid")
    assert ok(boss.client.patch(url, json={"description": "Cimento e areia"}))["description"] == (
        "Cimento e areia"
    )
    # mandar o mesmo valor não é mudar
    ok(boss.client.patch(url, json={"amount": "900.00"}))


def test_a_canceled_entry_is_history(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    entry = new_entry(boss)

    canceled = ok(act(boss, entry, "cancel", reason="Nota errada"))

    assert (canceled["status"], canceled["cancel_reason"]) == ("canceled", "Nota errada")
    refused(
        boss.client.patch(f"{URL}/{entry['id']}", json={"amount": "1.00"}), 409, "entry_canceled"
    )
    refused(pay(boss, entry), 409, "entry_canceled")
    refused(act(boss, entry, "cancel", reason="De novo"), 409, "entry_canceled")
    refused(
        act(boss, entry, "split", new_id=new_id(), amount="1.00", due_on=in_days(1)),
        409,
        "entry_canceled",
    )
    assert boss.client.delete(f"{URL}/{entry['id']}").status_code == 405  # RN-19


# baixa e estorno


def test_paying_and_undoing(identity_app: FastAPI, outbox: Outbox, owner_engine: Engine) -> None:
    boss = owner(identity_app, outbox)
    entry = new_entry(boss, due_on=in_days(-3))
    assert entry["status"] == "overdue"

    paid = ok(pay(boss, entry, paid_on=in_days(-1), payment_method="boleto"))

    assert (paid["status"], paid["paid_on"], paid["payment_method"]) == (
        "paid",
        in_days(-1),
        "boleto",
    )
    refused(pay(boss, entry), 409, "entry_paid")
    refused(act(boss, entry, "cancel", reason="Pago por engano"), 409, "entry_paid")
    undone = ok(act(boss, entry, "unpay"))
    assert (undone["status"], undone["paid_on"], undone["payment_method"]) == (
        "overdue",
        None,
        None,
    )
    refused(act(boss, entry, "unpay"), 409, "entry_not_paid")
    assert fields(pay(boss, entry, paid_on=in_days(1))) == ["paid_on"]  # ninguém paga amanhã
    ok(act(boss, entry, "cancel", reason="Compra devolvida"))
    with owner_engine.connect() as connection:
        actions = connection.scalars(
            text("select action from audit_log where entity_id = :id order by id"),
            {"id": entry["id"]},
        ).all()
    assert actions == ["entry.paid", "entry.unpaid", "entry.canceled"]


def test_two_people_pay_once(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    entry = new_entry(boss)

    with ThreadPoolExecutor(4) as pool:
        codes = sorted(
            answer.status_code for answer in pool.map(lambda _: pay(boss, entry), range(4))
        )

    assert codes == [200, 409, 409, 409]


# dividir


def test_splitting_keeps_everything_but_the_amount(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    entry = new_entry(
        boss, project_id=project["id"], stage_id=project["stages"][0]["id"], amount="1000.00"
    )
    part = {"new_id": new_id(), "amount": "400.00", "due_on": in_days(30)}

    made = ok(act(boss, entry, "split", **part), 201)

    assert (made["id"], made["amount"], made["due_on"]) == (part["new_id"], "400.00", in_days(30))
    assert read(boss, entry)["amount"] == "600.00"
    for field in ("project", "stage", "category", "description", "counterparty", "issued_on"):
        assert made[field] == entry[field]
    refused(act(boss, entry, "split", **part), 409, "already_exists")  # o mesmo envio de novo
    assert read(boss, entry)["amount"] == "600.00"
    for wrong in ("600.00", "700.00"):
        body = part | {"new_id": new_id(), "amount": wrong}
        assert fields(act(boss, entry, "split", **body)) == ["amount"]
    ok(pay(boss, entry))
    refused(act(boss, entry, "split", **(part | {"new_id": new_id()})), 409, "entry_paid")


# parcelas do orçamento


def generate(person: Person, budget_id: str, **changes: Any) -> Any:
    body = {"count": 3, "first_due_on": "2027-01-10"} | changes
    return person.client.post(f"/api/v1/budgets/{budget_id}/receivables", json=body)


def test_the_accepted_total_becomes_installments(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    budget = approved_budget(boss)
    refused(generate(boss, budget["id"]), 409, "budget_not_ready")  # ainda sem obra
    project = ok(boss.client.post(f"/api/v1/budgets/{budget['id']}/start-project", json={}))
    shown = ok(boss.client.get(f"/api/v1/budgets/{budget['id']}"))
    assert shown["can_generate_receivables"] is True

    made = ok(generate(boss, budget["id"]), 201)

    assert made["entries"] == [
        {"installment_no": 1, "amount": "2733.34", "due_on": "2027-01-10"},
        {"installment_no": 2, "amount": "2733.33", "due_on": "2027-02-10"},
        {"installment_no": 3, "amount": "2733.33", "due_on": "2027-03-10"},
    ]
    refused(generate(boss, budget["id"]), 409, "already_generated")
    entries = listed(boss, project_id=project["id"], direction="receivable")
    assert [(e["category"], e["description"], e["counterparty"]) for e in entries] == [
        ("contract", "Reforma do apartamento 302", "Marina Costa")
    ] * 3
    shown = ok(boss.client.get(f"/api/v1/budgets/{budget['id']}"))
    assert shown["can_generate_receivables"] is False


def test_receivables_come_back_only_after_all_are_canceled(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    budget = approved_budget(boss)
    ok(boss.client.post(f"/api/v1/budgets/{budget['id']}/start-project", json={}))
    ok(generate(boss, budget["id"], count=2), 201)
    first, second = listed(boss, direction="receivable")

    ok(act(boss, first, "cancel", reason="Renegociado"))
    refused(generate(boss, budget["id"]), 409, "already_generated")
    ok(act(boss, second, "cancel", reason="Renegociado"))
    ok(generate(boss, budget["id"], count=4), 201)

    open_ones = listed(boss, direction="receivable", status="open")
    assert [e["amount"] for e in open_ones] == ["2050.00"] * 4


def test_generating_twice_at_once_makes_one_set(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    budget = approved_budget(boss)
    ok(boss.client.post(f"/api/v1/budgets/{budget['id']}/start-project", json={}))

    with ThreadPoolExecutor(4) as pool:
        codes = sorted(
            answer.status_code
            for answer in pool.map(lambda _: generate(boss, budget["id"]), range(4))
        )

    assert codes == [201, 409, 409, 409]
    assert len(listed(boss)) == 3


@pytest.mark.parametrize("count", [0, 61])
def test_the_number_of_installments_has_limits(
    identity_app: FastAPI, outbox: Outbox, count: int
) -> None:
    boss = owner(identity_app, outbox)
    budget = approved_budget(boss)

    assert fields(generate(boss, budget["id"], count=count)) == ["count"]


def test_what_cannot_generate_installments(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    refused(generate(boss, sent_budget(boss)["id"]), 409, "budget_not_ready")
    project = started_project(boss)
    url = f"/api/v1/projects/{project['id']}/addenda"
    less = ok(boss.client.post(url, json={"kind": "suppression", "title": "Menos piso"}), 201)
    stages = [
        {
            "id": new_id(),
            "name": "Revestimento",
            "target_stage_id": project["stages"][1]["id"],
            "items": [item("Piso", "1", "m²", "40.00")],
        }
    ]
    body = draft(less, stages=stages, discount_amount="0.00", valid_until="2099-01-01")
    saved = ok(boss.client.put(f"/api/v1/budgets/{less['id']}", json=body))
    ok(send(boss, saved))
    decision = {"decision": "approved", "name": "Marina"}
    ok(boss.client.post(f"/api/v1/budgets/{less['id']}/decision", json=decision))

    refused(generate(boss, less["id"]), 409, "budget_not_ready")  # supressão não gera parcela


# lista


def test_the_list_filters_sums_and_uses_few_queries(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    late = new_entry(boss, due_on=in_days(-2), description="Cimento", project_id=project["id"])
    with queries(identity_app) as one:
        listed(boss)
    paid = new_entry(boss, description="Areia", counterparty="Depósito São Jorge")
    ok(pay(boss, paid))
    gone = new_entry(boss, description="Brita")
    ok(act(boss, gone, "cancel", reason="Engano"))
    income = new_entry(boss, direction="receivable", category="other", description="Venda de sobra")
    for index in range(8):
        new_entry(boss, description=f"Conta {index}", due_on=in_days(index + 1))
    with queries(identity_app) as many:
        listed(boss)
    assert len(one) == len(many) <= 10

    def names(**params: Any) -> list[str]:
        return [entry["description"] for entry in listed(boss, **params)]

    assert names(status="overdue") == ["Cimento"]
    assert names(status="paid") == ["Areia"]
    assert names(status="canceled") == ["Brita"]
    assert "Brita" not in names(status="not_canceled")
    assert {"Cimento", "Areia"} <= set(names(status="not_canceled", direction="payable"))
    assert names(status="open", direction="payable") == [
        "Cimento",
        *(f"Conta {index}" for index in range(8)),
    ]
    assert names(direction="receivable") == ["Venda de sobra"]
    assert names(search="sao jorge") == ["Areia"]
    assert names(search="apartamento 302") == ["Cimento"]
    assert names(project_id=project["id"]) == ["Cimento"]
    assert names(due_from=in_days(7), due_to=in_days(8), direction="payable") == [
        "Conta 6",
        "Conta 7",
    ]
    whole = ok(boss.client.get(URL, params={"status": "open", "direction": "payable"}))
    assert (whole["total"], whole["amount_total"]) == (9, "4500.00")
    assert (late["status"], income["direction"]) == ("overdue", "receivable")


# o que cada papel vê


def test_the_manager_only_handles_project_bills(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    manager = member(identity_app, outbox, boss, "manager")
    project = started_project(boss)
    of_project = new_entry(manager, project_id=project["id"], amount="250.00")
    income = new_entry(
        boss, project_id=project["id"], direction="receivable", category="contract", amount="999.00"
    )
    rent = new_entry(boss, category="overhead", description="Aluguel", amount="777.00")

    seen = manager.client.get(URL)
    assert [entry["id"] for entry in ok(seen)["items"]] == [of_project["id"]]
    assert ok(seen)["amount_total"] == "250.00"
    assert "999.00" not in seen.text
    assert "777.00" not in seen.text
    for hidden in (income, rent):
        refused(manager.client.get(f"{URL}/{hidden['id']}"), 404, "not_found")
        refused(
            manager.client.patch(f"{URL}/{hidden['id']}", json={"description": "Outro nome"}),
            404,
            "not_found",
        )
    ok(manager.client.patch(f"{URL}/{of_project['id']}", json={"amount": "260.00"}))
    # não vira despesa da empresa nem conta a receber por aqui
    body = {
        "direction": "payable",
        "category": "overhead",
        "description": "Aluguel",
        "amount": "10.00",
        "due_on": "2027-01-10",
    }
    refused(manager.client.post(URL, json=body), 403, "forbidden")
    receivable = body | {
        "direction": "receivable",
        "category": "other",
        "project_id": project["id"],
    }
    refused(manager.client.post(URL, json=receivable), 403, "forbidden")
    refused(
        manager.client.patch(f"{URL}/{of_project['id']}", json={"project_id": None}),
        403,
        "forbidden",
    )
    refused(pay(manager, of_project), 403, "forbidden")


# planilha


def rows(answer: Any) -> list[list[str]]:
    assert answer.headers["content-type"] == "text/csv; charset=utf-8"
    assert answer.content.startswith(b"\xef\xbb\xbf")  # o Excel reconhece os acentos
    return list(csv.reader(io.StringIO(answer.content.decode("utf-8-sig")), delimiter=";"))


def test_the_spreadsheet_opens_in_portuguese_and_runs_no_formula(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    new_entry(
        boss,
        project_id=project["id"],
        stage_id=project["stages"][0]["id"],
        description="=HYPERLINK(1)",
        counterparty="@fornecedor; com ponto e vírgula",
        amount="1234.50",
        due_on="2027-01-10",
    )

    answer = boss.client.get("/api/v1/exports/finance.csv")

    header, line = rows(answer)
    data = dict(zip(header, line, strict=True))
    assert 'filename="lancamentos.csv"' in answer.headers["content-disposition"]
    assert data["Tipo"] == "A pagar"
    assert data["Valor"] == "1234,50"
    assert data["Vencimento"] == "10/01/2027"
    assert data["Obra"] == "Reforma do apartamento 302"
    assert data["Etapa"] == "Alvenaria"
    assert data["Situação"] == "Em aberto"
    assert data["Descrição"] == "'=HYPERLINK(1)"  # SEC-16
    assert data["Fornecedor ou pagador"] == "'@fornecedor; com ponto e vírgula"
    with owner_engine.connect() as connection:
        found = connection.scalar(
            text("select count(*) from audit_log where action = 'export.finance'")
        )
    assert found >= 1


def test_the_spreadsheet_can_cover_a_period(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    for due in ("2027-01-10", "2027-02-10", "2027-03-10"):
        new_entry(boss, due_on=due)

    answer = boss.client.get(
        "/api/v1/exports/finance.csv", params={"due_from": "2027-02-01", "due_to": "2027-02-28"}
    )

    assert [line[rows(answer)[0].index("Vencimento")] for line in rows(answer)[1:]] == [
        "10/02/2027"
    ]


def test_two_companies_never_meet_in_an_export(identity_app: FastAPI, outbox: Outbox) -> None:
    one, two = owner(identity_app, outbox), owner(identity_app, outbox)
    new_entry(one, description="Segredo da primeira")

    assert "Segredo" not in two.client.get("/api/v1/exports/finance.csv").text


def test_a_stage_with_entries_stays(identity_app: FastAPI, outbox: Outbox) -> None:
    """RN-14: etapa com lançamento não sai, mesmo se ele foi cancelado."""
    boss = owner(identity_app, outbox)
    stage = {"id": new_id(), "name": "Pintura", "planned_cost": "10.00"}
    project = new_project(boss, stages=[stage])
    entry = new_entry(boss, project_id=project["id"], stage_id=stage["id"])
    ok(act(boss, entry, "cancel", reason="Engano"))

    refused(
        boss.client.put(f"/api/v1/projects/{project['id']}/stages", json={"stages": []}),
        409,
        "stage_in_use",
    )
