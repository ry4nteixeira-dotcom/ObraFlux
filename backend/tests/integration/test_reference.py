"""O cenário de referência inteiro (quickstart.md), pela API, do orçamento à supressão."""

from decimal import Decimal
from typing import Any

from fastapi import FastAPI

from tests.integration.accounts import Outbox, browser, member, owner
from tests.integration.builders import (
    draft,
    in_days,
    item,
    new_client,
    new_entry,
    new_id,
    new_worker,
    ok,
    reference_budget,
    refused,
    send,
)

Json = dict[str, Any]


def test_the_whole_story(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    api, visitor = boss.client, browser(identity_app)

    # 1. orçamento
    budget = reference_budget(boss)
    assert (budget["cost_total"], budget["items_total"]) == ("6200.00", "8266.46")
    assert (budget["price_total"], budget["effective_margin"]) == ("8200.00", "24.39")
    assert [(s["cost"], s["price"]) for s in budget["stages"]] == [
        ("3200.00", "4266.56"),
        ("3000.00", "3999.90"),
    ]

    # 2. aceite e obra
    ok(send(boss, budget))
    link = ok(api.get(f"/api/v1/budgets/{budget['id']}/share-link"))["url"]
    token = link.split("#")[1]
    seen = visitor.post("/api/v1/public/budgets", json={"token": token})
    assert ok(seen)["price_total"] == "8200.00"
    for word in ("cost", "markup", "margin", "6200"):
        assert word not in seen.text
    answer = {"token": token, "decision": "approved", "name": "Marina Costa", "revision": 1}
    ok(visitor.post("/api/v1/public/budgets/decision", json=answer))
    start = f"/api/v1/budgets/{budget['id']}/start-project"
    project = ok(api.post(start, json={}))
    assert ok(api.post(start, json={}))["id"] == project["id"]
    assert ok(api.get("/api/v1/projects"))["total"] == 1
    a, b = project["stages"]
    assert (a["planned_cost"], b["planned_cost"]) == ("3200.00", "3000.00")

    # 3. parcelas
    opening = {"balance": "5000.00", "date": in_days(-1)}
    ok(api.patch("/api/v1/organization/cash-opening", json=opening))
    receivables = f"/api/v1/budgets/{budget['id']}/receivables"
    parts = {"count": 3, "first_due_on": in_days(0)}
    manager = member(identity_app, outbox, boss, "manager")
    refused(manager.client.post(receivables, json=parts), 403, "forbidden")
    made = ok(api.post(receivables, json=parts), 201)["entries"]
    assert [entry["amount"] for entry in made] == ["2733.34", "2733.33", "2733.33"]
    refused(api.post(receivables, json=parts), 409, "already_generated")

    # 4. execução
    paid = {"paid_on": in_days(0), "payment_method": "pix"}
    bill = new_entry(
        boss, project_id=project["id"], stage_id=a["id"], amount="1300.00", due_on=in_days(0)
    )
    ok(api.post(f"/api/v1/finance/entries/{bill['id']}/pay", json=paid))
    crew = [new_worker(boss, name=f"Pessoa {n}", daily_rate="200.00") for n in range(3)]
    logs = [{"worker_id": w["id"], "stage_id": a["id"], "day_fraction": "1"} for w in crew]
    day = {"project_id": project["id"], "work_date": in_days(0), "logs": logs}
    ok(api.post("/api/v1/work-logs/batch", json=day))
    ok(
        api.patch(
            f"/api/v1/projects/{project['id']}/stages/{a['id']}/progress", json={"progress": 40}
        )
    )
    query = {"project_id": project["id"], "direction": "receivable"}
    first = ok(api.get("/api/v1/finance/entries", params=query))["items"][0]
    ok(api.post(f"/api/v1/finance/entries/{first['id']}/pay", json=paid))

    # 5. resultado
    def result() -> Json:
        found: Json = ok(api.get(f"/api/v1/projects/{project['id']}/result"))
        return found

    found = result()
    assert (found["contracted"], found["committed"]) == ("8200.00", "1900.00")
    assert (found["planned_margin"], found["projected_margin"]) == ("24.39", "24.39")
    assert found["realized_profit"] == "1433.34"
    assert [stage["attention"] for stage in found["stages"]] == [["cost_ahead"], []]
    assert ok(api.get(f"/api/v1/projects/{project['id']}"))["progress"] == "20.65"
    work = ok(api.get("/api/v1/dashboard"))["works"][0]
    assert work["reasons"][0]["points"] == 19
    refused(manager.client.get("/api/v1/finance/cash-flow", params={}), 403, "forbidden")

    # 6. fechamento
    def cash() -> tuple[str, str, str]:
        params = {"from": in_days(0), "to": in_days(70)}
        flow = ok(api.get("/api/v1/finance/cash-flow", params=params))
        last = flow["periods"][-1]["projected_balance"]
        return flow["today_balance"], last, flow["unclosed_work_logs"]

    assert cash() == ("6433.34", "11900.00", "600.00")
    status = f"/api/v1/projects/{project['id']}/status"
    ok(api.post(status, json={"status": "active"}))
    refused(api.post(status, json={"status": "completed"}), 409, "open_work_logs")
    for _ in range(2):  # fechar, cancelar e fechar de novo dá no mesmo
        seen = ok(api.post("/api/v1/work-logs/closing/preview", json={"until": in_days(0)}))
        ids = [log_id for group in seen["groups"] for log_id in group["work_log_ids"]]
        closing = {"work_log_ids": ids, "fingerprint": seen["fingerprint"], "due_on": in_days(3)}
        assert ok(api.post("/api/v1/work-logs/closing", json=closing), 201)["total"] == "600.00"
        assert result()["committed"] == "1900.00"
        assert cash() == ("6433.34", "11300.00", "0.00")
        query = {"status": "open", "direction": "payable"}
        bills = ok(api.get("/api/v1/finance/entries", params=query))["items"]
        assert sum(Decimal(entry["amount"]) for entry in bills) == 600
        for entry in bills:
            url = f"/api/v1/finance/entries/{entry['id']}/cancel"
            ok(api.post(url, json={"reason": "Conferência"}))

    # 7. supressão
    less = {"kind": "suppression", "title": "Menos porcelanato"}
    addendum = ok(api.post(f"/api/v1/projects/{project['id']}/addenda", json=less), 201)
    line = item("Porcelanato", "20", "m²", "40.00")
    stages = [{"id": new_id(), "name": b["name"], "target_stage_id": b["id"], "items": [line]}]
    body = draft(addendum, stages=stages, discount_amount="0.00", valid_until=in_days(10))
    saved = ok(api.put(f"/api/v1/budgets/{addendum['id']}", json=body))
    assert saved["price_total"] == "1066.64"
    ok(send(boss, saved))
    decision = {"decision": "approved", "name": "Marina Costa"}
    ok(api.post(f"/api/v1/budgets/{addendum['id']}/decision", json=decision))
    found = result()
    assert (found["contracted"], found["planned_cost"]) == ("7133.36", "5400.00")
    assert found["planned_margin"] == "24.30"
    assert found["contract_receivables_gap"] == "1066.64"
    assert [stage["planned_cost"] for stage in found["stages"]] == ["3200.00", "2200.00"]
    assert ok(api.get(f"/api/v1/projects/{project['id']}"))["progress"] == "23.70"

    # quem não é da empresa não vê nada disto
    other = owner(identity_app, outbox)
    refused(other.client.get(f"/api/v1/projects/{project['id']}/result"), 404, "not_found")
    assert ok(other.client.get("/api/v1/dashboard"))["works"] == []
    assert new_client(other)["id"] != project["client"]["id"]
