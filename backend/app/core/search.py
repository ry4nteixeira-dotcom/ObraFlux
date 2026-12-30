"""Busca por texto sem diferenciar maiúsculas nem acentos."""

from typing import Any

from sqlalchemy import ColumnElement, func, or_
from sqlalchemy.orm import InstrumentedAttribute

ACCENTED = "áàâãäéèêëíìîïóòôõöúùûüçñ"
PLAIN = "aaaaaeeeeiiiiooooouuuucn"
_TABLE = str.maketrans(ACCENTED, PLAIN)


def contains(term: str, *columns: InstrumentedAttribute[Any]) -> ColumnElement[bool]:
    """`%` e `_` valem como letras. O termo vai como parâmetro (SEC-27)."""
    wanted = term.lower().translate(_TABLE)
    return or_(
        *(
            func.translate(func.lower(column), ACCENTED, PLAIN).contains(wanted, autoescape=True)
            for column in columns
        )
    )
