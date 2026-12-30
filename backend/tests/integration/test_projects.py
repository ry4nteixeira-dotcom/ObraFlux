"""RF-11 a RF-13, RF-26 e RF-39; RN-10 a RN-12, RN-14, RN-38 e RN-43: a obra e as etapas dela."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import Engine, text

from tests.integration.accounts import Outbox, Person, member, owner
from tests.integration.builders import (
    approved_budget,
    fields,
    in_days,
    new_budget,
    new_client,
    new_id,
    new_project,
    ok,
    queries,
    refused,
    sent_budget,
    started_project,
)

URL = "/api/v1/projects"


def read(person: Person, project_id: str) -> dict[str, Any]:
    return ok(person.client.get(f"{URL}/{project_id}"))


def move(person: Person, project_id: str, status: str) -> Any:
    return person.client.post(f"{URL}/{project_id}/status", json={"status": status})


def progress(person: Person, project: dict[str, Any], stage: int, value: int) -> Any:
    stage_id = project["stages"][stage]["id"]
    return person.client.patch(
        f"{URL}/{project['id']}/stages/{stage_id}/progress", json={"progress": value}
    )


# do orçamento à obra


def test_an_approved_budget_becomes_a_project(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    budget = approved_budget(boss)

    project = ok(
        boss.client.post(
            f"/api/v1/budgets/{budget['id']}/start-project",
            json={"starts_on": "2027-01-04", "due_on": "2027-02-26"},
        )
    )

    assert (project["number"], project["name"]) == (1, "Reforma do apartamento 302")
    assert project["client"]["id"] == budget["client"]["id"]
    assert (project["status"], project["starts_on"], project["due_on"]) == (
        "planned",
        "2027-01-04",
        "2027-02-26",
    )
    assert project["contracted"] == "8200.00"
    assert project["planned_cost"] == "6200.00"
    assert project["planned_margin"] == "24.39"
    assert [
        (stage["name"], stage["planned_cost"], stage["progress"], stage["from_budget"])
        for stage in project["stages"]
    ] == [("Alvenaria", "3200.00", 0, True), ("Revestimento", "3000.00", 0, True)]
    assert read(boss, project["id"]) == project
    linked = ok(boss.client.get(f"/api/v1/budgets/{budget['id']}"))["project"]
    assert linked == {"id": project["id"], "name": project["name"], "status": "planned"}


def test_starting_twice_makes_one_project(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    budget = approved_budget(boss)

    with ThreadPoolExecutor(4) as pool:
        made = list(
            pool.map(
                lambda _: ok(
                    boss.client.post(f"/api/v1/budgets/{budget['id']}/start-project", json={})
                )["id"],
                range(4),
            )
        )

    assert len(set(made)) == 1
    listed = ok(boss.client.get(URL))
    assert listed["total"] == 1
    assert len(read(boss, made[0])["stages"]) == 2


@pytest.mark.parametrize("state", ["draft", "sent", "rejected"])
def test_only_an_approved_budget_starts_a_project(
    identity_app: FastAPI, outbox: Outbox, state: str
) -> None:
    boss = owner(identity_app, outbox)
    budget = new_budget(boss) if state == "draft" else sent_budget(boss)
    if state == "rejected":
        ok(
            boss.client.post(
                f"/api/v1/budgets/{budget['id']}/decision",
                json={"decision": "rejected", "name": "Marina"},
            )
        )

    refused(
        boss.client.post(f"/api/v1/budgets/{budget['id']}/start-project", json={}),
        409,
        "budget_not_ready",
    )


# obra em andamento


def test_a_project_already_running_is_registered(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    client = new_client(boss)

    project = ok(
        boss.client.post(
            URL,
            json={
                "client_id": client["id"],
                "name": "Fachada do prédio",
                "address": "Rua das Acácias, 10",
                "status": "active",
                "base_contract_amount": "50000.00",
                "starts_on": "2026-11-02",
                "due_on": in_days(60),
                "stages": [
                    {"id": new_id(), "name": "Pintura", "planned_cost": "20000.00"},
                    {"id": new_id(), "name": "Reparos", "planned_cost": "10000.00"},
                ],
            },
        ),
        201,
    )

    assert (project["contracted"], project["planned_cost"]) == ("50000.00", "30000.00")
    assert (project["status"], project["planned_margin"]) == ("active", "40.00")
    assert [stage["from_budget"] for stage in project["stages"]] == [False, False]


def test_without_contract_there_is_no_margin(identity_app: FastAPI, outbox: Outbox) -> None:
    project = new_project(owner(identity_app, outbox), base_contract_amount="0.00")

    assert (project["contracted"], project["planned_margin"]) == ("0.00", None)
    assert project["progress"] is None  # sem etapa não há o que medir


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"name": "a"}, "name"),
        ({"name": "a" * 161}, "name"),
        ({"address": "a" * 301}, "address"),
        ({"base_contract_amount": "-1.00"}, "base_contract_amount"),
        ({"base_contract_amount": 10}, "base_contract_amount"),
        ({"status": "completed"}, "status"),
        ({"starts_on": "2027-02-01", "due_on": "2027-01-01"}, "due_on"),
        ({"contracted": "10.00"}, "contracted"),
        ({"stages": [{"id": new_id(), "name": "", "planned_cost": "1.00"}]}, "stages.0.name"),
    ],
)
def test_bad_project_data_points_at_the_field(
    identity_app: FastAPI, outbox: Outbox, changes: dict[str, Any], field: str
) -> None:
    boss = owner(identity_app, outbox)
    body = {"client_id": new_client(boss)["id"], "name": "Fachada"} | changes

    assert fields(boss.client.post(URL, json=body)) == [field]


def test_the_project_data_is_edited(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = new_project(boss, starts_on="2027-01-04")
    url = f"{URL}/{project['id']}"

    changed = ok(boss.client.patch(url, json={"name": "Fachada norte", "due_on": "2027-03-01"}))

    assert (changed["name"], changed["starts_on"], changed["due_on"]) == (
        "Fachada norte",
        "2027-01-04",
        "2027-03-01",
    )
    assert fields(boss.client.patch(url, json={"due_on": "2027-01-01"})) == ["due_on"]
    assert ok(boss.client.patch(url, json={"due_on": None}))["due_on"] is None


# etapas e progresso


def test_progress_is_weighted_by_the_planned_cost(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)

    changed = ok(progress(boss, project, 0, 40))

    assert changed["progress"] == "20.65"  # 40% de 3.200 sobre 6.200
    first, second = changed["stages"]
    assert (first["progress"], first["progress_updated_at"] is not None) == (40, True)
    assert (second["progress"], second["progress_updated_at"]) == (0, None)
    # repetir o mesmo valor não finge que alguém mediu de novo
    again = ok(progress(boss, project, 0, 40))
    assert again["stages"][0]["progress_updated_at"] == first["progress_updated_at"]
    for value in (-1, 101, 40.5):
        assert fields(progress(boss, project, 0, value)) == ["progress"]  # type: ignore[arg-type]


def test_without_planned_cost_progress_is_a_simple_average(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    stages = [{"id": new_id(), "name": name, "planned_cost": "0.00"} for name in "ABC"]
    project = new_project(boss, stages=stages)

    assert ok(progress(boss, project, 0, 50))["progress"] == "16.67"


def test_stages_are_edited_together(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    ok(progress(boss, project, 0, 40))
    alvenaria, revestimento = project["stages"]
    limpeza = new_id()

    changed = ok(
        boss.client.put(
            f"{URL}/{project['id']}/stages",
            json={
                "stages": [
                    {"id": revestimento["id"], "name": "Revestimentos", "due_on": "2027-02-26"},
                    {"id": alvenaria["id"], "name": "Alvenaria", "starts_on": "2027-01-04"},
                    {"id": limpeza, "name": "Limpeza", "planned_cost": "300.00"},
                ]
            },
        )
    )

    assert [
        (stage["id"], stage["name"], stage["planned_cost"], stage["progress"])
        for stage in changed["stages"]
    ] == [
        (revestimento["id"], "Revestimentos", "3000.00", 0),
        (alvenaria["id"], "Alvenaria", "3200.00", 40),
        (limpeza, "Limpeza", "300.00", 0),
    ]


def test_the_contract_does_not_change_through_the_stages(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    """RN-31: o previsto que veio do orçamento só muda por aditivo ou supressão."""
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    url = f"{URL}/{project['id']}/stages"
    first, second = [{"id": s["id"], "name": s["name"]} for s in project["stages"]]

    answer = boss.client.put(url, json={"stages": [first | {"planned_cost": "1.00"}, second]})
    assert fields(answer) == ["stages.0.planned_cost"]
    refused(boss.client.put(url, json={"stages": [first]}), 409, "stage_from_budget")
    same = ok(boss.client.put(url, json={"stages": [first | {"planned_cost": "3200.00"}, second]}))
    assert same["planned_cost"] == "6200.00"


def test_a_stage_added_by_hand_can_leave(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    stages = [{"id": new_id(), "name": n, "planned_cost": "10.00"} for n in ("Pintura", "Reparos")]
    project = new_project(boss, stages=stages)
    url = f"{URL}/{project['id']}/stages"

    kept = ok(boss.client.put(url, json={"stages": [{"id": stages[1]["id"], "name": "Reparos"}]}))

    assert [stage["name"] for stage in kept["stages"]] == ["Reparos"]
    twice = [{"id": stages[1]["id"], "name": "Reparos"}] * 2
    assert fields(boss.client.put(url, json={"stages": twice})) == ["stages.1.id"]
    many = [{"id": new_id(), "name": "Etapa"} for _ in range(51)]
    assert fields(boss.client.put(url, json={"stages": many})) == ["stages"]


def test_late_projects_and_stages_are_told(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    stages = [
        {"id": new_id(), "name": "Pintura", "due_on": in_days(-5)},
        {"id": new_id(), "name": "Reparos", "due_on": in_days(5)},
    ]
    project = new_project(boss, due_on=in_days(-2), stages=stages)

    assert project["overdue"] is True
    assert [stage["overdue"] for stage in project["stages"]] == [True, False]
    done = ok(progress(boss, project, 0, 100))
    assert [stage["overdue"] for stage in done["stages"]] == [False, False]
    ok(move(boss, project["id"], "active"))
    assert ok(move(boss, project["id"], "completed"))["overdue"] is False


# situações


ALLOWED = {
    "planned": {"active", "canceled"},
    "active": {"paused", "completed", "canceled"},
    "paused": {"active", "completed", "canceled"},
    "completed": {"active"},
    "canceled": set(),
}
PATHS = {
    "planned": [],
    "active": ["active"],
    "paused": ["active", "paused"],
    "completed": ["active", "completed"],
    "canceled": ["canceled"],
}


@pytest.mark.parametrize("current", list(ALLOWED))
def test_every_transition_follows_the_table(
    identity_app: FastAPI, outbox: Outbox, current: str
) -> None:
    boss = owner(identity_app, outbox)
    for target in ALLOWED:
        project = new_project(boss)
        for step in PATHS[current]:
            project = ok(move(boss, project["id"], step))
        assert project["status"] == current
        assert set(project["next_statuses"]) == ALLOWED[current]

        answer = move(boss, project["id"], target)

        if target in ALLOWED[current]:
            moved = ok(answer)
            assert moved["status"] == target
            assert (moved["completed_on"] is not None) == (target == "completed")
        else:
            refused(answer, 409, "invalid_transition")


def test_only_who_runs_the_company_reopens(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    manager = member(identity_app, outbox, boss, "manager")
    project = new_project(manager)
    for step in ("active", "completed"):
        ok(move(manager, project["id"], step))

    assert read(manager, project["id"])["next_statuses"] == []
    refused(move(manager, project["id"], "active"), 403, "forbidden")
    assert ok(move(boss, project["id"], "active"))["completed_on"] is None


def test_a_closed_project_is_read_only(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    ok(move(boss, project["id"], "canceled"))
    url = f"{URL}/{project['id']}"

    refused(progress(boss, project, 0, 10), 409, "project_closed")
    refused(boss.client.patch(url, json={"name": "Outro nome"}), 409, "project_closed")
    refused(boss.client.put(f"{url}/stages", json={"stages": []}), 409, "project_closed")
    refused(
        boss.client.post(
            f"{url}/change-requests",
            json={"description": "Trocar o piso", "requested_on": "2026-12-01"},
        ),
        409,
        "project_closed",
    )


def test_status_changes_are_audited(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    project = new_project(boss)
    ok(move(boss, project["id"], "active"))

    with owner_engine.connect() as connection:
        row = connection.execute(
            text("select action, details from audit_log where entity_id = :id"),
            {"id": project["id"]},
        ).one()
    assert (row.action, row.details) == (
        "project.status_changed",
        {"from": "planned", "to": "active"},
    )


# alterações pedidas


def test_change_requests_are_kept_with_their_answer(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = new_project(boss)
    url = f"{URL}/{project['id']}/change-requests"
    body = {
        "id": new_id(),
        "description": "Trocar o piso da varanda",
        "requested_on": "2026-12-20",
    }

    created = ok(boss.client.post(url, json=body), 201)

    assert created == body | {"status": "open"}
    refused(boss.client.post(url, json=body), 409, "already_exists")
    changed = ok(
        boss.client.patch(f"/api/v1/change-requests/{created['id']}", json={"status": "declined"})
    )
    assert changed["status"] == "declined"
    later = ok(
        boss.client.post(url, json=body | {"id": new_id(), "requested_on": "2026-12-22"}), 201
    )
    listed = ok(boss.client.get(url))
    assert [item["id"] for item in listed["items"]] == [later["id"], created["id"]]


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"description": "a"}, "description"),
        ({"description": "a" * 2001}, "description"),
        ({"requested_on": "ontem"}, "requested_on"),
        ({"requested_on": "2101-01-01"}, "requested_on"),
    ],
)
def test_bad_change_requests_point_at_the_field(
    identity_app: FastAPI, outbox: Outbox, changes: dict[str, Any], field: str
) -> None:
    boss = owner(identity_app, outbox)
    project = new_project(boss)
    body = {"description": "Trocar o piso", "requested_on": "2026-12-20"} | changes

    assert fields(boss.client.post(f"{URL}/{project['id']}/change-requests", json=body)) == [field]


# acesso de campo (RF-39)


def keys(value: Any) -> set[str]:
    if isinstance(value, dict):
        return set(value) | {key for item in value.values() for key in keys(item)}
    if isinstance(value, list):
        return {key for item in value for key in keys(item)}
    return set()


def give_access(boss: Person, project_id: str, *people: str) -> list[str]:
    url = f"{URL}/{project_id}/members"
    listed = ok(boss.client.get(url))["items"]
    chosen = [item["membership_id"] for item in listed if item["name"] in people]
    ok(boss.client.put(url, json={"membership_ids": chosen}))
    return chosen


def test_the_field_sees_only_its_projects_and_never_money(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    worker = member(identity_app, outbox, boss, "field")
    mine, other = started_project(boss), started_project(boss)
    assert ok(worker.client.get(URL))["items"] == []
    refused(worker.client.get(f"{URL}/{mine['id']}"), 404, "not_found")

    give_access(boss, mine["id"], "Pessoa field")

    listed = worker.client.get(URL)
    opened = worker.client.get(f"{URL}/{mine['id']}")
    changed = progress(worker, mine, 0, 40)
    assert [item["id"] for item in ok(listed)["items"]] == [mine["id"]]
    assert ok(changed)["stages"][0]["progress"] == 40
    for answer in (listed, opened, changed):
        found = keys(ok(answer))
        money = ("cost", "amount", "contract", "margin", "price", "base")
        assert not [key for key in found if any(word in key for word in money)]
        for value in ("8200.00", "6200.00", "3200.00"):
            assert value not in answer.text
    refused(progress(worker, other, 0, 40), 404, "not_found")


def test_taking_access_away_works_at_once(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    worker = member(identity_app, outbox, boss, "field")
    project = started_project(boss)
    give_access(boss, project["id"], "Pessoa field")
    ok(worker.client.get(f"{URL}/{project['id']}"))

    give_access(boss, project["id"])

    refused(worker.client.get(f"{URL}/{project['id']}"), 404, "not_found")
    refused(progress(worker, project, 0, 10), 404, "not_found")


def test_only_field_people_need_access(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    member(identity_app, outbox, boss, "manager")
    member(identity_app, outbox, boss, "field")
    project = started_project(boss)
    url = f"{URL}/{project['id']}/members"

    listed = ok(boss.client.get(url))["items"]

    assert [(item["name"], item["has_access"]) for item in listed] == [("Pessoa field", False)]
    members = ok(boss.client.get("/api/v1/members"))["items"]
    manager = next(item["id"] for item in members if item["role"] == "manager")
    for wrong in (manager, new_id()):
        assert fields(boss.client.put(url, json={"membership_ids": [wrong]})) == ["membership_ids"]


# lista


def test_the_list_filters_and_uses_few_queries(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    first = started_project(boss)
    with queries(identity_app) as one:
        ok(boss.client.get(URL))
    done = new_project(boss, name="Fachada", client_name="Café Mirante")
    for step in ("active", "completed"):
        ok(move(boss, done["id"], step))
    for index in range(10):
        new_project(boss, name=f"Obra {index}")
    with queries(identity_app) as many:
        ok(boss.client.get(URL))

    assert len(one) == len(many) <= 10

    def names(**params: str) -> list[str]:
        return [item["name"] for item in ok(boss.client.get(URL, params=params))["items"]]

    assert names(status="completed") == ["Fachada"]
    assert "Fachada" not in names(status="open")
    assert names(search="cafe") == ["Fachada"]
    assert names(search="apartamento") == [first["name"]]
    row = next(i for i in ok(boss.client.get(URL))["items"] if i["id"] == first["id"])
    assert row == {
        "id": first["id"],
        "number": 1,
        "name": "Reforma do apartamento 302",
        "client_name": "Marina Costa",
        "status": "planned",
        "due_on": None,
        "overdue": False,
        "progress": "0.00",
        "contracted": "8200.00",
        "planned_cost": "6200.00",
    }
    with queries(identity_app) as single:
        read(boss, first["id"])
    assert len(single) <= 10
