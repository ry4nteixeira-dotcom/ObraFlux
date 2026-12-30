"""RN-01 a RN-03, RN-16 e RN-28, com os mesmos casos que a tela usa."""

import json
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from app.core.errors import AppError
from app.core.money import (
    check_amount,
    installments,
    line_cost,
    line_price,
    margin_of,
    markup_from_margin,
)

CASES: dict[str, Any] = json.loads(
    (Path(__file__).resolve().parents[3] / "specs/001-nucleo/calculos.json").read_text("utf-8")
)


@pytest.mark.parametrize("case", CASES["linhas"])
def test_line_cost_and_price(case: dict[str, str]) -> None:
    cost = line_cost(Decimal(case["quantity"]), Decimal(case["unit_cost"]))

    assert str(cost) == case["cost"]
    assert str(line_price(cost, Decimal(case["markup"]))) == case["price"]


@pytest.mark.parametrize("case", CASES["markup_da_margem"])
def test_markup_comes_from_the_wanted_margin(case: dict[str, str]) -> None:
    assert str(markup_from_margin(Decimal(case["margin"]))) == case["markup"]


@pytest.mark.parametrize("case", CASES["margem_do_markup"])
def test_markup_and_margin_are_different(case: dict[str, str]) -> None:
    price = line_price(Decimal("100000.00"), Decimal(case["markup"]))

    assert str(margin_of(price, Decimal("100000.00"))) == case["margin"]


@pytest.mark.parametrize("case", CASES["margem_efetiva"])
def test_effective_margin(case: dict[str, str | None]) -> None:
    margin = margin_of(Decimal(case["price"] or 0), Decimal(case["cost"] or 0))

    assert (None if margin is None else str(margin)) == case["margin"]


@pytest.mark.parametrize("case", CASES["parcelas"])
def test_installments_add_up_to_the_exact_total(case: dict[str, Any]) -> None:
    parts = installments(Decimal(case["amount"]), case["count"])

    assert [str(part) for part in parts] == case["parts"]
    assert sum(parts) == Decimal(case["amount"])


def test_an_installment_is_never_zero() -> None:
    with pytest.raises(AppError) as refused:
        installments(Decimal("0.02"), 3)

    assert refused.value.code == "validation_error"


def test_a_computed_amount_has_a_limit() -> None:
    assert check_amount(Decimal("999999999.99"), "price_total") == Decimal("999999999.99")
    with pytest.raises(AppError) as refused:
        check_amount(Decimal("1000000000.00"), "price_total")

    assert (refused.value.status, refused.value.code) == (422, "amount_too_large")
    assert refused.value.errors == [{"field": "price_total", "code": "amount_too_large"}]
