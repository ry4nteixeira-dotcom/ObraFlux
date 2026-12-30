"""Base das entradas e saídas da API (SEC-21; data-model.md, "Limites de entrada")."""

import re
from collections.abc import Callable
from datetime import date
from decimal import Decimal
from typing import Annotated, Any
from uuid import UUID

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    PlainSerializer,
    StringConstraints,
    WithJsonSchema,
    field_validator,
)
from pydantic_core import PydanticCustomError

from app.core.money import MAX_AMOUNT

DEFAULT_MAX_TEXT = 5000


def _reject_null(value: Any) -> None:
    if isinstance(value, str):
        if "\x00" in value:
            raise ValueError("caractere nulo")
    elif isinstance(value, dict):
        for key, item in value.items():
            _reject_null(key)
            _reject_null(item)
    elif isinstance(value, (list, tuple, set, frozenset)):
        for item in value:
            _reject_null(item)


class InputModel(BaseModel):
    """Recusa campo desconhecido e caractere nulo.

    Todo texto para em 5000 caracteres, salvo se o campo definir o próprio máximo.
    """

    model_config = ConfigDict(extra="forbid", str_max_length=DEFAULT_MAX_TEXT)

    @field_validator("*")
    @classmethod
    def _no_null_character(cls, value: Any) -> Any:
        _reject_null(value)
        return value


# dinheiro e quantidade viajam como texto: número do JSON vira ponto flutuante no navegador


def _decimal(
    places: int, maximum: Decimal, above_zero: bool = False, signed: bool = False
) -> Callable[[Any], Decimal]:
    sign = "-?" if signed else ""
    pattern = re.compile(rf"{sign}[0-9]{{1,12}}(\.[0-9]{{1,{places}}})?")

    def parse(value: Any) -> Decimal:
        if not isinstance(value, str) or not pattern.fullmatch(value):
            raise PydanticCustomError("decimal_text", "precisa ser um texto como 1250.90")
        number = Decimal(value)
        if abs(number) > maximum:
            raise PydanticCustomError("amount_too_large", "acima do máximo")
        if above_zero and number == 0:
            raise PydanticCustomError("must_be_positive", "precisa ser maior que zero")
        return number

    return parse


def _text(example: str) -> WithJsonSchema:
    return WithJsonSchema({"type": "string", "examples": [example]})


def plain(value: Decimal) -> str:
    """100.0000 vira 100, sem notação científica."""
    return format(value.normalize(), "f")


Money = Annotated[Decimal, BeforeValidator(_decimal(2, MAX_AMOUNT)), _text("1250.90")]
# saldo de conta pode estar no vermelho
Balance = Annotated[
    Decimal, BeforeValidator(_decimal(2, MAX_AMOUNT, signed=True)), _text("-1250.90")
]
Price = Annotated[Decimal, BeforeValidator(_decimal(2, MAX_AMOUNT, True)), _text("1250.90")]
Markup = Annotated[Decimal, BeforeValidator(_decimal(2, Decimal("999.99"))), _text("33.33")]
Quantity = Annotated[Decimal, BeforeValidator(_decimal(4, Decimal(1_000_000), True)), _text("12.5")]

MoneyOut = Annotated[Decimal, PlainSerializer(lambda value: f"{value:.2f}", return_type=str)]
QuantityOut = Annotated[Decimal, PlainSerializer(plain, return_type=str)]

Day = Annotated[date, Field(ge=date(2000, 1, 1), le=date(2100, 12, 31))]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
Search = Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)]


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int


class IdIn(InputModel):
    """Corpo de quem só cria: o `id` vem da tela, e repetir o envio não duplica (RNF-12)."""

    id: UUID | None = None
