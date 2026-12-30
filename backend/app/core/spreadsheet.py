"""CSV que abre direto na planilha em português (RF-22) e não executa nada (SEC-16)."""

import csv
import io
from collections.abc import Iterable, Sequence
from datetime import date
from decimal import Decimal

from starlette.responses import Response

# um texto que começa assim viraria fórmula na planilha de quem abre
FORMULA = ("=", "+", "-", "@", "\t", "\r", "\n")

Cell = str | int | Decimal | date | None


def _write(value: Cell) -> str:
    if value is None:
        return ""
    if isinstance(value, Decimal):
        return f"{value:.2f}".replace(".", ",")
    if isinstance(value, date):
        return value.strftime("%d/%m/%Y")
    if isinstance(value, int):
        return str(value)
    return f"'{value}" if value.startswith(FORMULA) else value


def spreadsheet(name: str, header: Sequence[str], rows: Iterable[Sequence[Cell]]) -> Response:
    text = io.StringIO(newline="")
    writer = csv.writer(text, delimiter=";")
    writer.writerow(header)
    writer.writerows([_write(value) for value in row] for row in rows)
    return Response(
        # a marca no começo é o que faz o Excel reconhecer os acentos
        text.getvalue().encode("utf-8-sig"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )
