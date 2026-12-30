"""Dinheiro exato (RN-01 a RN-03, RN-16, RN-28): Decimal, com metade para longe do zero."""

from decimal import ROUND_HALF_UP, Decimal

from app.core.errors import AppError, field_error

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
HUNDRED = Decimal(100)
MAX_AMOUNT = Decimal("999999999.99")  # digitado ou calculado
MAX_MARGIN = Decimal("90.90")


def cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, ROUND_HALF_UP)


def line_cost(quantity: Decimal, unit_cost: Decimal) -> Decimal:
    return cents(quantity * unit_cost)


def line_price(cost: Decimal, markup_percent: Decimal) -> Decimal:
    return cents(cost * (HUNDRED + markup_percent) / HUNDRED)


def markup_from_margin(margin_percent: Decimal) -> Decimal:
    return cents(margin_percent * HUNDRED / (HUNDRED - margin_percent))


def margin_of(price: Decimal, cost: Decimal) -> Decimal | None:
    """Quanto do preço sobra, em %. Sem preço, não há margem."""
    if price == 0:
        return None
    return cents((price - cost) * HUNDRED / price)


def installments(amount: Decimal, count: int, field: str = "count") -> list[Decimal]:
    """Divide em partes que somam o total exato: o centavo restante vai para as primeiras."""
    total = int(amount / CENT)
    base, extra = divmod(total, count)
    if base == 0:
        raise field_error(field, "installment_too_small")
    return [(base + (index < extra)) * CENT for index in range(count)]


def check_amount(value: Decimal, field: str) -> Decimal:
    if value > MAX_AMOUNT:
        raise AppError(422, "amount_too_large", [{"field": field, "code": "amount_too_large"}])
    return value


def reais(value: Decimal) -> str:
    """R$ 8.200,00, para e-mail: na tela, quem escreve é a interface."""
    text = f"{value:,.2f}".replace(",", " ").replace(".", ",").replace(" ", ".")
    return f"R$ {text}"
