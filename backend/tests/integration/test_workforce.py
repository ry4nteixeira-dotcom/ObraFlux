"""RF-17, RF-18, RF-19 e RF-29; RN-13, RN-20 a RN-22, RN-35, RN-41 e RN-43."""

import csv
import io
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import Engine, text

from tests.integration.accounts import Outbox, Person, member, owner
from tests.integration.builders import (
    fields,
    in_days,
    new_id,
    new_project,
    new_worker,
    ok,
    queries,
    refused,
    started_project,
)

WORKERS = "/api/v1/workers"
LOGS = "/api/v1/work-logs"


def log(
    worker: dict[str, Any], fraction: str = "1", stage: dict[str, Any] | None = None
) -> dict[str, Any]:
    return {
        "worker_id": worker["id"],
        "stage_id": stage["id"] if stage else None,
        "day_fraction": fraction,
    }


def record(
    person: Person, project: dict[str, Any], *logs: dict[str, Any], on: str | None = None
) -> Any:
    body = {"project_id": project["id"], "work_date": on or in_days(0), "logs": list(logs)}
    return person.client.post(f"{LOGS}/batch", json=body)


def day(person: Person, project: dict[str, Any], on: str | None = None) -> dict[str, Any]:
    params = {"project_id": project["id"], "date": on or in_days(0)}
    found: dict[str, Any] = ok(person.client.get(f"{LOGS}/day", params=params))
    return found


def preview(person: Person, **changes: Any) -> dict[str, Any]:
    found: dict[str, Any] = ok(
        person.client.post(f"{LOGS}/closing/preview", json={"until": in_days(0)} | changes)
    )
    return found


def close(person: Person, seen: dict[str, Any], due_on: str | None = None) -> Any:
    ids = [log_id for group in seen["groups"] for log_id in group["work_log_ids"]]
    body = {
        "work_log_ids": ids,
        "fingerprint": seen["fingerprint"],
        "due_on": due_on or in_days(5),
    }
    return person.client.post(f"{LOGS}/closing", json=body)


def give_access(boss: Person, project: dict[str, Any]) -> None:
    url = f"/api/v1/projects/{project['id']}/members"
    ids = [item["membership_id"] for item in ok(boss.client.get(url))["items"]]
    ok(boss.client.put(url, json={"membership_ids": ids}))


def open_logs(person: Person) -> str:
    params = {"from": in_days(0), "to": in_days(0)}
    found: str = ok(person.client.get("/api/v1/finance/cash-flow", params=params))[
        "unclosed_work_logs"
    ]
    return found


# profissionais


def test_workers_are_kept_and_archived(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    body = {
        "id": new_id(),
        "name": "João Pereira",
        "trade": "Pedreiro",
        "phone": "(11) 0000-0000",
        "daily_rate": "200.00",
    }

    made = ok(boss.client.post(WORKERS, json=body), 201)

    assert made == body | {"archived": False}
    refused(boss.client.post(WORKERS, json=body), 409, "already_exists")
    changed = ok(boss.client.patch(f"{WORKERS}/{made['id']}", json={"daily_rate": "220.00"}))
    assert (changed["daily_rate"], changed["trade"]) == ("220.00", "Pedreiro")
    new_worker(boss, name="Ana Ribeiro", trade="Azulejista")

    def names(**params: str) -> list[str]:
        return [item["name"] for item in ok(boss.client.get(WORKERS, params=params))["items"]]

    assert names() == ["Ana Ribeiro", "João Pereira"]
    assert names(search="joao") == ["João Pereira"]
    assert names(search="azulej") == ["Ana Ribeiro"]
    assert ok(boss.client.post(f"{WORKERS}/{made['id']}/archive"))["archived"] is True
    assert names() == ["Ana Ribeiro"]
    assert names(archived="true") == ["João Pereira"]
    ok(boss.client.post(f"{WORKERS}/{made['id']}/unarchive"))
    assert names() == ["Ana Ribeiro", "João Pereira"]


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"name": "J"}, "name"),
        ({"name": "J" * 161}, "name"),
        ({"trade": "a" * 61}, "trade"),
        ({"phone": "1" * 31}, "phone"),
        ({"daily_rate": "-1.00"}, "daily_rate"),
        ({"daily_rate": 200}, "daily_rate"),
        ({"daily_rate": "1000000000.00"}, "daily_rate"),
        ({"salary": "10.00"}, "salary"),
    ],
)
def test_bad_worker_data_points_at_the_field(
    identity_app: FastAPI, outbox: Outbox, changes: dict[str, Any], field: str
) -> None:
    boss = owner(identity_app, outbox)
    body = {"name": "João", "daily_rate": "200.00"} | changes

    assert fields(boss.client.post(WORKERS, json=body)) == [field]


# equipe da obra


def test_the_crew_of_a_project_comes_first_in_the_day(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    carlos, joao, late = (new_worker(boss, name=n) for n in ("Carlos", "João", "Zeca"))
    url = f"/api/v1/projects/{project['id']}/workers"
    crew = [
        {"worker_id": joao["id"], "role_note": "Assentamento", "starts_on": in_days(-5)},
        {"worker_id": late["id"], "role_note": None, "starts_on": in_days(3)},
    ]

    saved = ok(boss.client.put(url, json={"workers": crew}))

    assert [(w["name"], w["role_note"], w["starts_on"]) for w in saved["items"]] == [
        ("João", "Assentamento", in_days(-5)),
        ("Zeca", None, in_days(3)),
    ]
    assert ok(boss.client.get(url)) == saved
    sheet = day(boss, project)
    assert [(w["name"], w["assigned"]) for w in sheet["workers"]] == [
        ("João", True),
        ("Carlos", False),
        ("Zeca", False),  # só começa daqui a três dias
    ]
    # RN-35: quem não foi atribuído também pode ser lançado
    ok(record(boss, project, log(carlos)))
    bad = [{"worker_id": joao["id"], "starts_on": in_days(2), "ends_on": in_days(1)}]
    assert fields(boss.client.put(url, json={"workers": bad})) == ["workers.0.ends_on"]
    twice = [{"worker_id": joao["id"]}] * 2
    assert fields(boss.client.put(url, json={"workers": twice})) == ["workers.1.worker_id"]
    ghost = [{"worker_id": new_id()}]
    assert fields(boss.client.put(url, json={"workers": ghost})) == ["workers.0.worker_id"]


# o dia


def test_a_day_is_recorded_in_one_request_and_corrected(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    alvenaria, revestimento = project["stages"]
    joao, carlos = new_worker(boss, name="João"), new_worker(boss, name="Carlos")

    sheet = ok(
        record(
            boss,
            project,
            log(joao, "1", alvenaria),
            log(carlos, "0.5", alvenaria),
            log(carlos, "0.5", revestimento),
        )
    )

    def found(sheet: dict[str, Any]) -> set[tuple[str, str | None, str]]:
        return {(x["worker_id"], x["stage_id"], x["day_fraction"]) for x in sheet["logs"]}

    assert found(sheet) == {
        (joao["id"], alvenaria["id"], "1"),
        (carlos["id"], alvenaria["id"], "0.5"),
        (carlos["id"], revestimento["id"], "0.5"),
    }
    # repetir o envio não duplica; zero apaga; o que não veio fica como estava
    again = ok(record(boss, project, log(joao, "1", alvenaria), log(carlos, "0", revestimento)))
    assert found(again) == {
        (joao["id"], alvenaria["id"], "1"),
        (carlos["id"], alvenaria["id"], "0.5"),
    }
    assert day(boss, project) == again
    assert day(boss, project, in_days(-1))["logs"] == []


def test_the_rate_of_the_day_is_copied(identity_app: FastAPI, outbox: Outbox) -> None:
    """RF-17: mudar a diária padrão não muda o que já foi registrado."""
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    joao = new_worker(boss, daily_rate="200.00")
    ok(record(boss, project, log(joao), on=in_days(-1)))

    ok(boss.client.patch(f"{WORKERS}/{joao['id']}", json={"daily_rate": "250.00"}))
    ok(record(boss, project, log(joao)))
    ok(record(boss, project, log(joao, "1.5"), on=in_days(-1)))  # corrigir não troca a diária

    listed = ok(boss.client.get(LOGS, params={"project_id": project["id"]}))
    assert [
        (x["work_date"], x["day_fraction"], x["rate"], x["amount"]) for x in listed["items"]
    ] == [
        (in_days(0), "1", "250.00", "250.00"),
        (in_days(-1), "1.5", "200.00", "300.00"),
    ]
    assert listed["amount_total"] == "550.00"


def test_nobody_works_more_than_a_day_and_a_half_in_a_project(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    """RN-20, com o exemplo do quickstart: 1 em A, meia em B e mais meia sem etapa."""
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    first, second = project["stages"]
    joao = new_worker(boss)
    ok(record(boss, project, log(joao, "1", first), log(joao, "0.5", second)))

    assert fields(record(boss, project, log(joao, "0.5"))) == ["logs.0.day_fraction"]

    assert len(day(boss, project)["logs"]) == 2
    # trocar de etapa no mesmo envio não estoura no meio do caminho
    ok(record(boss, project, log(joao, "0", first), log(joao, "1", second)))
    for wrong in ("2", "0.25", 1, "-1"):
        assert fields(record(boss, project, log(joao, wrong))) == [  # type: ignore[arg-type]
            "logs.0.day_fraction"
        ]
    twice = record(boss, project, log(joao, "0.5"), log(joao, "1"))
    assert fields(twice) == ["logs.1.worker_id"]


def test_the_limit_holds_when_two_people_save_together(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    joao = new_worker(boss)

    with ThreadPoolExecutor(2) as pool:
        codes = sorted(
            answer.status_code
            for answer in pool.map(
                lambda stage: record(boss, project, log(joao, "1", stage)), project["stages"]
            )
        )

    assert codes == [200, 422]


def test_work_in_another_project_is_a_warning(identity_app: FastAPI, outbox: Outbox) -> None:
    """RN-41: avisa e não bloqueia, sem dizer qual é a outra obra."""
    boss = owner(identity_app, outbox)
    one, two = started_project(boss), started_project(boss)
    joao = new_worker(boss)
    ok(record(boss, one, log(joao, "1")))

    before = day(boss, two)["workers"][0]
    ok(record(boss, two, log(joao, "1")))

    assert before["elsewhere"] == "1"
    assert day(boss, one)["workers"][0]["elsewhere"] == "1"


def test_which_days_and_projects_take_work(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    field = member(identity_app, outbox, boss, "field")
    joao = new_worker(boss)
    project = new_project(boss)
    give_access(boss, project)
    move = lambda to: ok(  # noqa: E731
        boss.client.post(f"/api/v1/projects/{project['id']}/status", json={"status": to})
    )
    ok(record(boss, project, log(joao), on=in_days(-40)))
    assert fields(record(boss, project, log(joao), on=in_days(1))) == ["work_date"]
    ok(record(field, project, log(joao), on=in_days(-7)))
    assert fields(record(field, project, log(joao), on=in_days(-8))) == ["work_date"]
    move("active")
    move("paused")
    refused(record(boss, project, log(joao)), 409, "project_paused")  # RN-43
    archived = new_worker(boss, name="Zeca")
    ok(boss.client.post(f"{WORKERS}/{archived['id']}/archive"))
    move("active")
    assert fields(record(boss, project, log(archived))) == ["logs.0.worker_id"]
    other = started_project(boss)["stages"][0]
    assert fields(record(boss, project, log(joao, "1", other))) == ["logs.0.stage_id"]
    many = [log({"id": new_id()}) for _ in range(101)]
    assert fields(record(boss, project, *many)) == ["logs"]


def test_the_field_only_corrects_what_it_wrote(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    field = member(identity_app, outbox, boss, "field")
    project, hidden = started_project(boss), started_project(boss)
    joao, carlos = new_worker(boss, name="João"), new_worker(boss, name="Carlos")
    refused(record(field, hidden, log(joao)), 404, "not_found")
    params = {"project_id": hidden["id"], "date": in_days(0)}
    refused(field.client.get(f"{LOGS}/day", params=params), 404, "not_found")
    url = f"/api/v1/projects/{project['id']}/members"
    ids = [item["membership_id"] for item in ok(boss.client.get(url))["items"]]
    ok(boss.client.put(url, json={"membership_ids": ids}))
    ok(record(boss, project, log(joao)))

    ok(record(field, project, log(carlos), log(joao)))  # o mesmo valor não é mudança
    refused(record(field, project, log(joao, "0.5")), 403, "log_of_other")
    ok(record(field, project, log(carlos, "0.5")))
    ok(record(boss, project, log(carlos, "1")))  # o escritório corrige qualquer uma

    answer = field.client.get(
        f"{LOGS}/day", params={"project_id": project["id"], "date": in_days(0)}
    )
    sheet = ok(answer)
    assert {x["worker_id"]: x["editable"] for x in sheet["logs"]} == {
        joao["id"]: False,
        carlos["id"]: True,
    }
    for word in ("200.00", "rate", "amount", "phone"):
        assert word not in answer.text


# fechamento


def test_closing_creates_one_bill_per_person_project_and_stage(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    first, second = project["stages"]
    joao = new_worker(boss, name="João Pereira", daily_rate="200.00")
    ana = new_worker(boss, name="Ana Ribeiro", daily_rate="250.00")
    ok(record(boss, project, log(joao, "1", first), log(ana, "0.5", second), on=in_days(-2)))
    ok(record(boss, project, log(joao, "1", first), on=in_days(-1)))
    ok(record(boss, project, log(joao, "1", second)))
    assert open_logs(boss) == "725.00"

    seen = preview(boss)

    assert [
        (g["worker"]["name"], g["stage"]["name"], g["days"], g["amount"]) for g in seen["groups"]
    ] == [
        ("Ana Ribeiro", "Revestimento", "0.5", "125.00"),
        ("João Pereira", "Alvenaria", "2", "400.00"),
        ("João Pereira", "Revestimento", "1", "200.00"),
    ]
    assert (seen["total"], seen["more"]) == ("725.00", False)
    done = ok(close(boss, seen, in_days(3)), 201)
    assert (done["entries"], done["total"]) == (3, "725.00")
    bills = ok(boss.client.get("/api/v1/finance/entries"))["items"]
    assert {
        (
            b["origin"],
            b["category"],
            b["counterparty"],
            b["stage"]["name"],
            b["amount"],
            b["due_on"],
        )
        for b in bills
    } == {
        ("closing", "labor", "Ana Ribeiro", "Revestimento", "125.00", in_days(3)),
        ("closing", "labor", "João Pereira", "Alvenaria", "400.00", in_days(3)),
        ("closing", "labor", "João Pereira", "Revestimento", "200.00", in_days(3)),
    }
    assert open_logs(boss) == "0.00"
    assert preview(boss)["groups"] == []
    refused(record(boss, project, log(joao, "0.5", second)), 409, "log_closed")
    ok(record(boss, project, log(joao, "1", second)))  # sem mudança, passa


def test_a_preview_that_got_old_closes_nothing(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    joao, ana = new_worker(boss, name="João"), new_worker(boss, name="Ana")
    ok(record(boss, project, log(joao), log(ana)))
    seen = preview(boss)

    ok(record(boss, project, log(joao, "0.5"), log(ana, "1.5")))  # o total é o mesmo

    refused(close(boss, seen), 409, "closing_changed")
    assert ok(boss.client.get("/api/v1/finance/entries"))["total"] == 0
    seen = preview(boss)
    ok(close(boss, seen), 201)
    refused(close(boss, seen), 409, "closing_changed")  # já fechadas


def test_closing_twice_at_once_makes_one_set(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    ok(record(boss, project, *(log(new_worker(boss, name=f"Pessoa {n}")) for n in range(5))))
    seen = preview(boss)

    with ThreadPoolExecutor(4) as pool:
        codes = sorted(
            answer.status_code for answer in pool.map(lambda _: close(boss, seen), range(4))
        )

    assert codes == [201, 409, 409, 409]
    assert ok(boss.client.get("/api/v1/finance/entries"))["total"] == 5


def test_a_canceled_closing_gives_the_logs_back(identity_app: FastAPI, outbox: Outbox) -> None:
    """RN-21, e a RN-13: fechar de novo vale mesmo com a obra já concluída."""
    boss = owner(identity_app, outbox)
    project = new_project(boss)
    joao = new_worker(boss, daily_rate="200.00")
    ok(record(boss, project, log(joao)))
    url = f"/api/v1/projects/{project['id']}/status"
    ok(boss.client.post(url, json={"status": "active"}))
    for closing in ("completed", "canceled"):
        refused(boss.client.post(url, json={"status": closing}), 409, "open_work_logs")
    ok(close(boss, preview(boss)), 201)
    ok(boss.client.post(url, json={"status": "completed"}))
    bill = ok(boss.client.get("/api/v1/finance/entries"))["items"][0]
    split = {"new_id": new_id(), "amount": "1.00", "due_on": in_days(1)}
    entry = f"/api/v1/finance/entries/{bill['id']}"
    refused(boss.client.post(f"{entry}/split", json=split), 409, "entry_from_closing")  # RN-15
    refused(boss.client.patch(entry, json={"amount": "1.00"}), 409, "entry_from_closing")

    ok(boss.client.post(f"{entry}/cancel", json={"reason": "Data errada"}))

    assert open_logs(boss) == "200.00"
    seen = preview(boss)
    assert seen["total"] == "200.00"
    ok(close(boss, seen), 201)
    assert open_logs(boss) == "0.00"


def test_work_without_a_rate_never_waits_for_a_closing(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    """Quem não recebe diária (o dono, por exemplo) não trava a obra."""
    boss = owner(identity_app, outbox)
    project = new_project(boss)
    ok(record(boss, project, log(new_worker(boss, daily_rate="0.00"))))

    assert preview(boss)["groups"] == []
    ok(boss.client.post(f"/api/v1/projects/{project['id']}/status", json={"status": "canceled"}))


def test_the_preview_filters_by_project_and_day(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    one, two = started_project(boss), started_project(boss)
    joao = new_worker(boss, daily_rate="200.00")
    ok(record(boss, one, log(joao), on=in_days(-3)))
    ok(record(boss, one, log(joao)))
    ok(record(boss, two, log(joao, "0.5")))

    assert preview(boss, project_id=one["id"])["total"] == "400.00"
    assert preview(boss, until=in_days(-1))["total"] == "200.00"
    assert preview(boss)["total"] == "500.00"


# lista e planilha


def test_the_list_filters_and_uses_few_queries(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    joao = new_worker(boss, name="João")
    ok(record(boss, project, log(joao, "1", project["stages"][0]), on=in_days(-9)))
    ok(close(boss, preview(boss)), 201)
    with queries(identity_app) as one:
        ok(boss.client.get(LOGS))
    crew = [new_worker(boss, name=f"Pessoa {n}") for n in range(8)]
    ok(record(boss, project, *(log(worker) for worker in crew)))
    with queries(identity_app) as many:
        ok(boss.client.get(LOGS))
    assert len(one) == len(many) <= 10

    def count(**params: Any) -> int:
        total: int = ok(boss.client.get(LOGS, params=params))["total"]
        return total

    assert (count(), count(status="open"), count(status="closed")) == (9, 8, 1)
    assert count(worker_id=joao["id"]) == 1
    assert count(project_id=new_project(boss)["id"]) == 0
    assert (count(date_from=in_days(-1)), count(date_to=in_days(-1))) == (8, 1)
    first = ok(boss.client.get(LOGS, params={"status": "closed"}))["items"][0]
    assert first == {
        "id": first["id"],
        "worker": {"id": joao["id"], "name": "João"},
        "project": {"id": project["id"], "name": project["name"], "status": "planned"},
        "stage": {"id": project["stages"][0]["id"], "name": "Alvenaria"},
        "work_date": in_days(-9),
        "day_fraction": "1",
        "rate": "200.00",
        "amount": "200.00",
        "closed": True,
        "entry_id": first["entry_id"],
    }
    with queries(identity_app) as sheet:
        day(boss, project)
    assert len(sheet) <= 10


def test_the_spreadsheet_has_every_day(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    joao = new_worker(boss, name="=João", trade="Pedreiro", daily_rate="200.00")
    ok(record(boss, project, log(joao, "0.5", project["stages"][0])))

    answer = boss.client.get("/api/v1/exports/work-logs.csv")

    lines = list(csv.reader(io.StringIO(answer.content.decode("utf-8-sig")), delimiter=";"))
    data = dict(zip(*lines, strict=True))
    assert (data["Profissional"], data["Diárias"], data["Valor"]) == ("'=João", "0,5", "100,00")
    assert (data["Obra"], data["Etapa"], data["Situação"]) == (
        project["name"],
        "Alvenaria",
        "Em aberto",
    )


def test_a_stage_with_work_stays(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    stage = {"id": new_id(), "name": "Pintura", "planned_cost": "10.00"}
    project = new_project(boss, stages=[stage])
    ok(record(boss, project, log(new_worker(boss), "1", stage)))

    refused(
        boss.client.put(f"/api/v1/projects/{project['id']}/stages", json={"stages": []}),
        409,
        "stage_in_use",
    )


def test_a_big_closing_is_quick(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    """RNF-13: 500 diárias em menos de 2 s; acima disso, a prévia vem em partes."""
    boss = owner(identity_app, outbox)
    project = started_project(boss)
    crew = [new_worker(boss, name=f"Pessoa {n:02}") for n in range(6)]
    with owner_engine.begin() as connection:
        connection.execute(
            text(
                """
                insert into work_logs (organization_id, worker_id, project_id, work_date,
                                       day_fraction, rate_snapshot, created_by)
                select p.organization_id, w.id, p.id, current_date - d, 1, 200, m.user_id
                from projects p
                join workers w on w.organization_id = p.organization_id
                join memberships m on m.organization_id = p.organization_id
                cross join generate_series(1, 100) d
                where p.id = :project
                """
            ),
            {"project": project["id"]},
        )
    seen = preview(boss)
    assert seen["more"] is True
    assert sum(len(group["work_log_ids"]) for group in seen["groups"]) == 500

    answer = close(boss, seen)

    ok(answer, 201)
    assert answer.elapsed.total_seconds() < 2
    assert preview(boss)["total"] == "20000.00"
    assert len(crew) == 6
