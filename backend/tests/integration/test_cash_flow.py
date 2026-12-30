"""RF-27; RN-32, RN-37 e RN-42: o que entrou, o que falta entrar e quanto sobra."""

from datetime import date, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import Engine, text

from tests.integration.accounts import Outbox, Person, owner
from tests.integration.builders import fields, in_days, new_entry, new_project, ok, queries

URL = "/api/v1/finance/cash-flow"


def day(offset: int) -> date:
    return date.fromisoformat(in_days(offset))


def month(offset: int = 0) -> str:
    """O primeiro dia do mês de hoje, mais tantos meses."""
    today = day(0)
    index = today.year * 12 + today.month - 1 + offset
    return date(index // 12, index % 12 + 1, 1).isoformat()


def flow(person: Person, **params: Any) -> dict[str, Any]:
    found: dict[str, Any] = ok(
        person.client.get(URL, params={"from": month(), "to": month(1), "group": "month"} | params)
    )
    return found


def opening(person: Person, balance: str = "5000.00", on: str | None = None) -> dict[str, Any]:
    body = {"balance": balance, "date": on or month()}
    found: dict[str, Any] = ok(person.client.patch("/api/v1/organization/cash-opening", json=body))
    return found


def paid(person: Person, amount: str, on: str, direction: str = "payable") -> None:
    entry = new_entry(person, amount=amount, due_on=on, direction=direction, category="other")
    body = {"paid_on": on, "payment_method": "pix"}
    ok(person.client.post(f"/api/v1/finance/entries/{entry['id']}/pay", json=body))


def test_realized_uses_the_payment_and_expected_the_due_date(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    opening(boss)
    paid(boss, "2733.34", in_days(0), "receivable")
    paid(boss, "1300.00", in_days(0))
    next_month = month(1)[:8] + "10"
    new_entry(boss, amount="2733.33", due_on=next_month, direction="receivable", category="other")

    found = flow(boss)

    assert found == {
        "opening": {"balance": "5000.00", "date": month()},
        "today_balance": "6433.34",
        "periods": [
            {
                "start": month(),
                "realized_in": "2733.34",
                "realized_out": "1300.00",
                "expected_in": "0.00",
                "expected_out": "0.00",
                "balance": "6433.34",
                "projected_balance": "6433.34",
            },
            {
                "start": month(1),
                "realized_in": "0.00",
                "realized_out": "0.00",
                "expected_in": "2733.33",
                "expected_out": "0.00",
                "balance": None,
                "projected_balance": "9166.67",
            },
        ],
        "overdue": {"in": "0.00", "out": "0.00"},
        "canceled_projects_in": "0.00",
        "unclosed_work_logs": "0.00",
    }


def test_without_an_opening_there_is_movement_but_no_balance(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    paid(boss, "10.00", in_days(0))

    found = flow(boss)

    assert (found["opening"], found["today_balance"]) == (None, None)
    assert found["periods"][0]["realized_out"] == "10.00"
    assert {(p["balance"], p["projected_balance"]) for p in found["periods"]} == {(None, None)}


def test_overdue_bills_count_and_overdue_income_does_not(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    """RN-42: conta vencida ainda vai sair do caixa; o que o cliente atrasou, não se conta."""
    boss = owner(identity_app, outbox)
    opening(boss, on=in_days(-40))
    new_entry(boss, amount="100.00", due_on=in_days(-1))
    new_entry(boss, amount="70.00", due_on=in_days(-1), direction="receivable", category="other")
    canceled = new_project(boss)
    new_entry(
        boss,
        project_id=canceled["id"],
        amount="33.00",
        due_on=in_days(0),
        direction="receivable",
        category="contract",
    )
    ok(boss.client.post(f"/api/v1/projects/{canceled['id']}/status", json={"status": "canceled"}))

    found = flow(boss)

    assert found["overdue"] == {"in": "70.00", "out": "100.00"}
    assert found["canceled_projects_in"] == "33.00"
    assert found["periods"][0]["expected_in"] == "0.00"
    assert found["periods"][0]["projected_balance"] == "4900.00"


def test_the_past_has_a_balance_and_no_projection(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    opening(boss, on=month(-2)[:8] + "15")
    paid(boss, "5.00", month(-2)[:8] + "10")  # antes do saldo informado: já está nele
    paid(boss, "30.00", month(-2)[:8] + "20")
    paid(boss, "200.00", month(-1)[:8] + "05", "receivable")

    found = flow(boss, **{"from": month(-3), "to": month(0)})

    assert [
        (p["realized_in"], p["realized_out"], p["balance"], p["projected_balance"])
        for p in found["periods"]
    ] == [
        ("0.00", "0.00", None, None),
        ("0.00", "35.00", "4970.00", None),
        ("200.00", "0.00", "5170.00", None),
        ("0.00", "0.00", "5170.00", "5170.00"),
    ]


def test_a_future_period_starts_from_what_comes_before_it(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    opening(boss, "100.00")
    new_entry(boss, amount="40.00", due_on=month(1)[:8] + "05")
    new_entry(boss, amount="7.00", due_on=month(2)[:8] + "05")

    found = flow(boss, **{"from": month(2), "to": month(2)})

    assert [p["projected_balance"] for p in found["periods"]] == ["53.00"]


def test_weeks_start_on_monday(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    new_entry(boss, amount="9.00", due_on=in_days(0))

    found = flow(boss, **{"from": in_days(0), "to": in_days(8), "group": "week"})

    monday = day(0) - timedelta(days=day(0).weekday())
    starts = [date.fromisoformat(p["start"]) for p in found["periods"]]
    assert starts[0] == monday
    assert all(start.weekday() == 0 for start in starts)
    assert found["periods"][0]["expected_out"] == "9.00"


@pytest.mark.parametrize(
    ("params", "field"),
    [
        ({"from": "2027-02-01", "to": "2027-01-01"}, "to"),
        ({"from": "2020-01-01", "to": "2027-01-01", "group": "week"}, "to"),
        ({"from": "ontem"}, "from"),
        ({"group": "day"}, "group"),
    ],
)
def test_bad_periods_point_at_the_field(
    identity_app: FastAPI, outbox: Outbox, params: dict[str, str], field: str
) -> None:
    boss = owner(identity_app, outbox)
    whole = {"from": month(), "to": month(1), "group": "month"} | params

    assert fields(boss.client.get(URL, params=whole)) == [field]


def test_the_opening_is_checked_and_audited(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    assert opening(boss, "-250.75") == {"balance": "-250.75", "date": month()}  # no vermelho
    url = "/api/v1/organization/cash-opening"
    for body, field in (
        ({"balance": "10.00", "date": in_days(1)}, "date"),
        ({"balance": 10, "date": month()}, "balance"),
        ({"balance": "10.00"}, "date"),
        ({"balance": "10000000000.00", "date": month()}, "balance"),
    ):
        assert fields(boss.client.patch(url, json=body)) == [field]
    with owner_engine.connect() as connection:
        details = connection.scalar(
            text(
                "select details from audit_log where action = 'cash.opening_changed' "
                "and organization_id = :company order by id desc limit 1"
            ),
            {"company": ok(boss.client.get("/api/v1/me"))["organization"]["id"]},
        )
    assert details == {"balance": "-250.75", "date": month()}


def test_the_flow_uses_few_queries(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    opening(boss)
    for offset in range(5):
        new_entry(boss, due_on=in_days(offset * 9))

    with queries(identity_app) as found:
        flow(boss, **{"from": month(-6), "to": month(6)})

    assert len(found) <= 10
