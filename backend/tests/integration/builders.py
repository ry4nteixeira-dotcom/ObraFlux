"""Apoio aos testes do produto: clientes, orçamentos e o cenário de referência (quickstart.md)."""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, timedelta
from typing import Any

from fastapi import FastAPI
from sqlalchemy import event

from tests.integration.accounts import Person

Json = dict[str, Any]


def new_id() -> str:
    return str(uuid.uuid4())


def in_days(days: int) -> str:
    # folga de um dia para nenhum teste depender do fuso de quem roda
    return (date.today() + timedelta(days=days)).isoformat()


def ok(response: Any, status: int = 200) -> Any:
    assert response.status_code == status, f"{response.status_code}: {response.text}"
    return response.json() if response.content else None


def refused(response: Any, status: int, code: str) -> Json:
    assert (response.status_code, response.json().get("code")) == (status, code), response.text
    body: Json = response.json()
    return body


def fields(response: Any) -> list[str]:
    assert response.status_code == 422, response.text
    return [item["field"] for item in response.json()["errors"]]


@contextmanager
def queries(app: FastAPI) -> Iterator[list[str]]:
    """Tudo que a aplicação manda ao banco enquanto o bloco roda (RNF-14)."""
    seen: list[str] = []

    def note(_c: Any, _cursor: Any, statement: str, *_: Any) -> None:
        seen.append(statement)

    event.listen(app.state.engine, "before_cursor_execute", note)
    try:
        yield seen
    finally:
        event.remove(app.state.engine, "before_cursor_execute", note)


def new_client(person: Person, **changes: Any) -> Json:
    body = {"name": "Marina Costa"} | changes
    created: Json = ok(person.client.post("/api/v1/clients", json=body), 201)
    return created


def item(description: str, quantity: str, unit: str, cost: str, category: str = "material") -> Json:
    return {
        "id": new_id(),
        "category": category,
        "description": description,
        "unit": unit,
        "quantity": quantity,
        "unit_cost": cost,
    }


def reference_stages() -> list[Json]:
    return [
        {
            "id": new_id(),
            "name": "Alvenaria",
            "items": [
                item("Blocos de concreto", "100", "un", "12.00"),
                item("Pedreiro", "10", "diárias", "200.00", "labor"),
            ],
        },
        {
            "id": new_id(),
            "name": "Revestimento",
            "items": [
                item("Porcelanato", "50", "m²", "40.00"),
                item("Azulejista", "4", "diárias", "250.00", "labor"),
            ],
        },
    ]


def new_budget(person: Person, client_id: str | None = None, **changes: Any) -> Json:
    """Rascunho vazio."""
    body = {
        "client_id": client_id or new_client(person)["id"],
        "title": "Reforma do apartamento 302",
        "valid_until": in_days(15),
    } | changes
    created: Json = ok(person.client.post("/api/v1/budgets", json=body), 201)
    return created


def draft(budget: Json, **changes: Any) -> Json:
    """O corpo do PUT: o orçamento de referência, com desconto, sobre este rascunho."""
    return {
        "lock_version": budget["lock_version"],
        "client_id": budget["client"]["id"],
        "title": budget["title"],
        "markup_percent": "33.33",
        "discount_amount": "66.46",
        "valid_until": budget["valid_until"],
        "terms": None,
        "stages": reference_stages(),
    } | changes


def save(person: Person, budget: Json, **changes: Any) -> Any:
    return person.client.put(f"/api/v1/budgets/{budget['id']}", json=draft(budget, **changes))


def reference_budget(person: Person, **changes: Any) -> Json:
    """O orçamento do cenário de referência, salvo: custo 6.200,00 e total 8.200,00."""
    saved: Json = ok(save(person, new_budget(person, **changes)))
    return saved


def send(person: Person, budget: Json) -> Any:
    return person.client.post(
        f"/api/v1/budgets/{budget['id']}/send", json={"lock_version": budget["lock_version"]}
    )


def sent_budget(person: Person, **changes: Any) -> Json:
    sent: Json = ok(send(person, reference_budget(person, **changes)))
    return sent


def approved_budget(person: Person, **changes: Any) -> Json:
    sent = sent_budget(person, **changes)
    body = {"decision": "approved", "name": "Marina Costa"}
    url = f"/api/v1/budgets/{sent['id']}/decision"
    approved: Json = ok(person.client.post(url, json=body))
    return approved


def started_project(person: Person, **changes: Any) -> Json:
    """A obra do cenário de referência: contratado 8.200,00 e previsto 3.200,00 + 3.000,00."""
    budget = approved_budget(person)
    url = f"/api/v1/budgets/{budget['id']}/start-project"
    project: Json = ok(person.client.post(url, json=changes))
    return project


def new_project(person: Person, client_name: str = "Marina Costa", **changes: Any) -> Json:
    """Obra que já estava em andamento, sem orçamento."""
    body = {
        "client_id": new_client(person, name=client_name)["id"],
        "name": "Fachada do prédio",
        "base_contract_amount": "1000.00",
    } | changes
    project: Json = ok(person.client.post("/api/v1/projects", json=body), 201)
    return project


def new_entry(person: Person, **changes: Any) -> Json:
    """Uma conta em aberto; sem mudanças, a pagar, da empresa e para daqui a pouco."""
    body = {
        "direction": "payable",
        "category": "material",
        "description": "Cimento",
        "amount": "500.00",
        "due_on": in_days(5),
    } | changes
    made: Json = ok(person.client.post("/api/v1/finance/entries", json=body), 201)["entries"][0]
    return made


def new_worker(person: Person, **changes: Any) -> Json:
    body = {"name": "João Pereira", "trade": "Pedreiro", "daily_rate": "200.00"} | changes
    worker: Json = ok(person.client.post("/api/v1/workers", json=body), 201)
    return worker
