"""Contas com dias, sempre no calendário da empresa."""

from calendar import monthrange
from datetime import date, timedelta


def add_months(day: date, months: int) -> date:
    """O mesmo dia do mês; se ele não existir, o último do mês (RN-40)."""
    index = day.year * 12 + day.month - 1 + months
    year, month = index // 12, index % 12 + 1
    return date(year, month, min(day.day, monthrange(year, month)[1]))


def first_of(period: str, day: date) -> date:
    """O primeiro dia da semana, que começa na segunda, ou do mês."""
    if period == "week":
        return day - timedelta(days=day.weekday())
    return day.replace(day=1)


def next_of(period: str, start: date) -> date:
    return start + timedelta(days=7) if period == "week" else add_months(start, 1)
