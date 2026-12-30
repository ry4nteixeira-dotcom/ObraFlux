"""Matriz de papéis (REQUIREMENTS §3) e isolamento (RNF-01), rota por rota.

As duas tabelas são conferidas contra as rotas que existem: rota nova sem linha aqui falha.
"""

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute, iter_route_contexts

from app.core.auth import MARK
from tests.integration.accounts import Outbox, Person, browser, invite, member, new_email, owner
from tests.integration.builders import (
    in_days,
    new_entry,
    new_id,
    new_worker,
    ok,
    reference_budget,
    started_project,
)
from tests.integration.conftest import MakeApp

OPEN = "public"
SIGNED_IN = "signed_in"
OWNER = "owner"
ADMIN = "owner,admin"
OFFICE = "owner,admin,manager"
ANYONE = "owner,admin,manager,field"

MATRIX = {
    "GET /health": OPEN,
    # conta e sessão
    "POST /auth/signup": OPEN,
    "POST /auth/login": OPEN,
    "POST /auth/logout": OPEN,
    "POST /auth/verify-email": OPEN,
    "POST /auth/resend-verification": SIGNED_IN,
    "POST /auth/forgot-password": OPEN,
    "POST /auth/reset-password": OPEN,
    "GET /me": SIGNED_IN,
    "POST /me/active-organization": SIGNED_IN,
    "GET /me/two-factor": SIGNED_IN,
    "POST /me/two-factor/setup": SIGNED_IN,
    "POST /me/two-factor/enable": SIGNED_IN,
    "POST /me/two-factor/disable": SIGNED_IN,
    # empresa e pessoas
    "GET /organization": ADMIN,
    "PATCH /organization": ADMIN,
    "POST /organization/transfer-ownership": OWNER,
    "GET /members": ADMIN,
    "PATCH /members/{membership_id}": ADMIN,
    "GET /invitations": ADMIN,
    "POST /invitations": ADMIN,
    "POST /invitations/{invitation_id}/revoke": ADMIN,
    "POST /public/invitations": OPEN,
    "POST /invitations/accept": OPEN,
    # clientes e orçamentos
    "GET /clients": OFFICE,
    "POST /clients": OFFICE,
    "GET /clients/{client_id}": OFFICE,
    "PATCH /clients/{client_id}": OFFICE,
    "POST /clients/{client_id}/archive": OFFICE,
    "POST /clients/{client_id}/unarchive": OFFICE,
    "GET /budgets": OFFICE,
    "POST /budgets": OFFICE,
    "GET /budgets/{budget_id}": OFFICE,
    "PUT /budgets/{budget_id}": OFFICE,
    "DELETE /budgets/{budget_id}": OFFICE,
    "POST /budgets/{budget_id}/duplicate": OFFICE,
    "POST /budgets/{budget_id}/revise": OFFICE,
    "POST /budgets/{budget_id}/send": OFFICE,
    # proposta e aceite
    "GET /budgets/{budget_id}/share-link": OFFICE,
    "POST /budgets/{budget_id}/decision": OFFICE,
    "POST /budgets/{budget_id}/send-email": OFFICE,
    "POST /budgets/{budget_id}/notify-decision": OFFICE,
    "POST /public/budgets": OPEN,
    "POST /public/budgets/decision": OPEN,
    # obras
    "POST /budgets/{budget_id}/start-project": OFFICE,
    "GET /projects": ANYONE,
    "POST /projects": OFFICE,
    "GET /projects/{project_id}": ANYONE,
    "PATCH /projects/{project_id}": OFFICE,
    "POST /projects/{project_id}/status": OFFICE,
    "PUT /projects/{project_id}/stages": OFFICE,
    "PATCH /projects/{project_id}/stages/{stage_id}/progress": ANYONE,
    "GET /projects/{project_id}/members": OFFICE,
    "PUT /projects/{project_id}/members": OFFICE,
    "POST /projects/{project_id}/addenda": OFFICE,
    "GET /projects/{project_id}/change-requests": OFFICE,
    "POST /projects/{project_id}/change-requests": OFFICE,
    "PATCH /change-requests/{request_id}": OFFICE,
    # financeiro: o gestor só trata de contas a pagar de obra (test_finance.py)
    "GET /finance/entries": OFFICE,
    "POST /finance/entries": OFFICE,
    "GET /finance/entries/{entry_id}": OFFICE,
    "PATCH /finance/entries/{entry_id}": OFFICE,
    "POST /finance/entries/{entry_id}/pay": ADMIN,
    "POST /finance/entries/{entry_id}/unpay": ADMIN,
    "POST /finance/entries/{entry_id}/cancel": ADMIN,
    "POST /finance/entries/{entry_id}/split": ADMIN,
    "POST /budgets/{budget_id}/receivables": ADMIN,
    "PATCH /organization/cash-opening": ADMIN,
    "GET /finance/cash-flow": ADMIN,
    "GET /exports/finance.csv": ADMIN,
    # equipe
    "GET /workers": OFFICE,
    "POST /workers": OFFICE,
    "GET /workers/{worker_id}": OFFICE,
    "PATCH /workers/{worker_id}": OFFICE,
    "POST /workers/{worker_id}/archive": OFFICE,
    "POST /workers/{worker_id}/unarchive": OFFICE,
    "GET /projects/{project_id}/workers": OFFICE,
    "PUT /projects/{project_id}/workers": OFFICE,
    "GET /work-logs": OFFICE,
    "GET /work-logs/day": ANYONE,
    "POST /work-logs/batch": ANYONE,
    "POST /work-logs/closing/preview": OFFICE,
    "POST /work-logs/closing": OFFICE,
    "GET /exports/work-logs.csv": ADMIN,
    # resultado e painel
    "GET /projects/{project_id}/result": OFFICE,
    "GET /dashboard": OFFICE,
    "GET /exports/clients.csv": ADMIN,
    "GET /exports/budgets.csv": ADMIN,
}

BUDGET = {
    "lock_version": 1,
    "client_id": new_id(),
    "title": "Invasão",
    "markup_percent": "0.00",
    "discount_amount": "0.00",
    "valid_until": in_days(9),
    "terms": None,
    "stages": [],
}

# corpo válido de cada rota que aponta para um registro: o que barra é a empresa, não o formato
BODIES: dict[str, Any] = {
    "PATCH /members/{membership_id}": {"disabled": True},
    "POST /invitations/{invitation_id}/revoke": None,
    "GET /clients/{client_id}": None,
    "PATCH /clients/{client_id}": {"name": "Invasão"},
    "POST /clients/{client_id}/archive": None,
    "POST /clients/{client_id}/unarchive": None,
    "GET /budgets/{budget_id}": None,
    "PUT /budgets/{budget_id}": BUDGET,
    "DELETE /budgets/{budget_id}": None,
    "POST /budgets/{budget_id}/duplicate": {},
    "POST /budgets/{budget_id}/revise": None,
    "POST /budgets/{budget_id}/send": {"lock_version": 1},
    "GET /budgets/{budget_id}/share-link": None,
    "POST /budgets/{budget_id}/decision": {"decision": "approved", "name": "Invasão"},
    "POST /budgets/{budget_id}/send-email": None,
    "POST /budgets/{budget_id}/notify-decision": None,
    "POST /budgets/{budget_id}/start-project": {},
    "GET /projects/{project_id}": None,
    "PATCH /projects/{project_id}": {"name": "Invasão"},
    "POST /projects/{project_id}/status": {"status": "canceled"},
    "PUT /projects/{project_id}/stages": {"stages": []},
    "PATCH /projects/{project_id}/stages/{stage_id}/progress": {"progress": 99},
    "GET /projects/{project_id}/members": None,
    "PUT /projects/{project_id}/members": {"membership_ids": []},
    "POST /projects/{project_id}/addenda": {"kind": "addition", "title": "Invasão"},
    "GET /projects/{project_id}/change-requests": None,
    "POST /projects/{project_id}/change-requests": {
        "description": "Invasão",
        "requested_on": in_days(0),
    },
    "PATCH /change-requests/{request_id}": {"status": "declined"},
    "GET /finance/entries/{entry_id}": None,
    "PATCH /finance/entries/{entry_id}": {"description": "Invasão"},
    "POST /finance/entries/{entry_id}/pay": {"paid_on": in_days(0), "payment_method": "pix"},
    "POST /finance/entries/{entry_id}/unpay": None,
    "POST /finance/entries/{entry_id}/cancel": {"reason": "Invasão"},
    "POST /finance/entries/{entry_id}/split": {
        "new_id": new_id(),
        "amount": "1.00",
        "due_on": in_days(1),
    },
    "POST /budgets/{budget_id}/receivables": {"count": 1, "first_due_on": in_days(1)},
    "GET /workers/{worker_id}": None,
    "PATCH /workers/{worker_id}": {"name": "Invasão"},
    "POST /workers/{worker_id}/archive": None,
    "POST /workers/{worker_id}/unarchive": None,
    "GET /projects/{project_id}/workers": None,
    "PUT /projects/{project_id}/workers": {"workers": []},
    "GET /projects/{project_id}/result": None,
}

NAMES = (
    "membership_id",
    "invitation_id",
    "client_id",
    "budget_id",
    "project_id",
    "stage_id",
    "request_id",
    "entry_id",
    "worker_id",
)


def _marks(dependant: Dependant) -> Iterator[str]:
    for child in dependant.dependencies:
        mark = getattr(child.call, MARK, None)
        if mark is not None:
            yield mark
        yield from _marks(child)


def declared(app: FastAPI) -> dict[str, str]:
    """A permissão de cada rota. `signed_in` vem por baixo dos papéis e só conta sozinha."""
    found = {}
    for route in iter_route_contexts(app.routes):
        path = route.path or ""
        if isinstance(route.original_route, APIRoute) and path.startswith("/api/v1"):
            marks = set(_marks(route.dependant))
            strongest = marks - {SIGNED_IN} or marks
            for method in route.methods or ():
                found[f"{method} {path.removeprefix('/api/v1')}"] = "+".join(sorted(strongest))
    return found


def test_every_route_has_the_permission_of_the_matrix(make_app: MakeApp) -> None:
    assert declared(make_app()) == MATRIX


def test_every_route_that_points_at_something_is_in_the_isolation_test() -> None:
    assert set(BODIES) == {route for route in MATRIX if "{" in route}


@pytest.mark.parametrize("role", ["manager", "field"])
def test_a_role_without_permission_is_refused(
    identity_app: FastAPI, outbox: Outbox, role: str
) -> None:
    person = member(identity_app, outbox, owner(identity_app, outbox), role)

    for route, permission in MATRIX.items():
        if permission in (OPEN, SIGNED_IN):
            continue
        method, path = route.split(" ", 1)
        url = "/api/v1" + path.format(**{name: new_id() for name in NAMES})
        status = person.client.request(method, url, json=BODIES.get(route)).status_code
        if role in permission.split(","):
            assert status != 403, route
        else:
            assert status == 403, f"{route}: {status}"


def test_visitors_are_refused_everywhere(identity_app: FastAPI) -> None:
    visitor = browser(identity_app)

    for route, permission in MATRIX.items():
        if permission != OPEN:
            method, path = route.split(" ", 1)
            assert visitor.request(method, f"/api/v1{path}").status_code == 401, route


def everything(app: FastAPI, outbox: Outbox, boss: Person) -> dict[str, str]:
    """Um registro de cada tipo, com o nome do parâmetro que as rotas usam."""
    worker = member(app, outbox, boss, "field")
    budget = reference_budget(boss)
    project = started_project(boss)
    wish = {"description": "Trocar o piso", "requested_on": in_days(0)}
    request = boss.client.post(f"/api/v1/projects/{project['id']}/change-requests", json=wish)
    mason = new_worker(boss)
    day = {"project_id": project["id"], "work_date": in_days(0)}
    log = {"worker_id": mason["id"], "day_fraction": "1"}
    ok(boss.client.post("/api/v1/work-logs/batch", json=day | {"logs": [log]}))
    listed = ok(boss.client.get("/api/v1/members"))["items"]
    return {
        "membership_id": next(item["id"] for item in listed if item["email"] == worker.email),
        "invitation_id": ok(invite(boss, new_email()), 201)["id"],
        "client_id": budget["client"]["id"],
        "budget_id": budget["id"],
        "project_id": project["id"],
        "stage_id": project["stages"][0]["id"],
        "request_id": ok(request, 201)["id"],
        "entry_id": new_entry(boss, project_id=project["id"])["id"],
        "worker_id": mason["id"],
    }


QUERIES = {"/finance/cash-flow": {"from": in_days(-30), "to": in_days(30)}}


def snapshot(person: Person) -> list[str]:
    """Tudo o que a pessoa vê nas listas, como texto: nem toda resposta é JSON."""
    routes = [route for route, permission in MATRIX.items() if route.startswith("GET ")]
    # o dia de uma obra pede a obra: o isolamento dele é conferido no fim do teste
    skip = ("/health", "/work-logs/day")
    paths = [route.split(" ")[1] for route in routes]
    lists = [path for path in paths if "{" not in path and path not in skip]
    seen = []
    for path in sorted(lists):
        answer = person.client.get(f"/api/v1{path}", params=QUERIES.get(path))
        assert answer.status_code == 200, f"{path}: {answer.text}"
        seen.append(answer.text)
    return seen


def test_one_company_never_reaches_another(identity_app: FastAPI, outbox: Outbox) -> None:
    first = owner(identity_app, outbox, "Primeira")
    second = owner(identity_app, outbox, "Segunda")
    ids = everything(identity_app, outbox, first)
    before = (snapshot(first), snapshot(second))

    for route, body in BODIES.items():
        method, path = route.split(" ", 1)
        response = second.client.request(method, "/api/v1" + path.format(**ids), json=body)
        assert response.status_code == 404, f"{route}: {response.status_code} {response.text}"

    assert (snapshot(first), snapshot(second)) == before
    client = {"client_id": ids["client_id"], "title": "Reforma"}
    assert second.client.post("/api/v1/budgets", json=client).status_code == 404
    client = {"client_id": ids["client_id"], "name": "Reforma"}
    assert second.client.post("/api/v1/projects", json=client).status_code == 404
    bill = {
        "direction": "payable",
        "category": "material",
        "description": "Invasão",
        "amount": "1.00",
        "due_on": in_days(1),
        "project_id": ids["project_id"],
    }
    assert second.client.post("/api/v1/finance/entries", json=bill).status_code == 404
    params = {"project_id": ids["project_id"], "date": in_days(0)}
    assert second.client.get("/api/v1/work-logs/day", params=params).status_code == 404
    day = {"project_id": ids["project_id"], "work_date": in_days(0), "logs": []}
    assert second.client.post("/api/v1/work-logs/batch", json=day).status_code == 404
    # o profissional de outra empresa não existe para esta
    own = started_project(second)["id"]
    log = {"worker_id": ids["worker_id"], "day_fraction": "1"}
    day = {"project_id": own, "work_date": in_days(0), "logs": [log]}
    assert second.client.post("/api/v1/work-logs/batch", json=day).status_code == 422
    own = reference_budget(second)
    copy = f"/api/v1/budgets/{own['id']}/duplicate"
    assert second.client.post(copy, json={"client_id": ids["client_id"]}).status_code == 404


def test_another_company_record_is_refused_inside_a_form(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    """A tentativa de cruzar empresas pelo corpo do pedido, e não pelo endereço (Fase 9)."""
    first = owner(identity_app, outbox, "Primeira")
    second = owner(identity_app, outbox, "Segunda")
    theirs = everything(identity_app, outbox, first)
    mine = everything(identity_app, outbox, second)
    wait = {"project_id": theirs["project_id"], "until": in_days(0)}
    preview = ok(first.client.post("/api/v1/work-logs/closing/preview", json=wait))
    before = snapshot(first)

    project = f"/api/v1/projects/{mine['project_id']}"
    bill = {
        "direction": "payable",
        "category": "material",
        "description": "Invasão",
        "amount": "1.00",
        "due_on": in_days(1),
        "project_id": mine["project_id"],
        "stage_id": theirs["stage_id"],
    }
    day = {"project_id": mine["project_id"], "work_date": in_days(0)}
    log = {"worker_id": mine["worker_id"], "day_fraction": "1", "stage_id": theirs["stage_id"]}
    attempts: list[tuple[str, str, Any]] = [
        ("POST", "/api/v1/finance/entries", bill),
        ("PATCH", f"/api/v1/finance/entries/{mine['entry_id']}", {"stage_id": theirs["stage_id"]}),
        ("POST", "/api/v1/work-logs/batch", day | {"logs": [log]}),
        ("PUT", f"{project}/members", {"membership_ids": [theirs["membership_id"]]}),
        ("PUT", f"{project}/workers", {"workers": [{"worker_id": theirs["worker_id"]}]}),
        (
            "POST",
            f"{project}/addenda",
            {"kind": "addition", "title": "Extra", "change_request_id": theirs["request_id"]},
        ),
        (
            "POST",
            "/api/v1/work-logs/closing",
            {
                "work_log_ids": preview["groups"][0]["work_log_ids"],
                "fingerprint": preview["fingerprint"],
                "due_on": in_days(1),
            },
        ),
        (
            "POST",
            "/api/v1/organization/transfer-ownership",
            {"membership_id": theirs["membership_id"]},
        ),
        (
            "POST",
            "/api/v1/me/active-organization",
            {"organization_id": first.me["organization"]["id"]},
        ),
    ]
    for method, path, body in attempts:
        response = second.client.request(method, path, json=body)
        assert response.status_code in (403, 404, 409, 422), f"{method} {path}: {response.text}"

    assert snapshot(first) == before
    seen = "".join(snapshot(second))
    for value in theirs.values():
        assert value not in seen
