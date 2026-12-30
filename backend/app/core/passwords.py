"""Recusa de senhas comuns (SEC-05). Sem regras de composição.

A lista é pequena, escrita para este projeto, e só tem o que passaria do mínimo de 12.
"""

from pathlib import Path

_LIST = Path(__file__).with_name("common_passwords.txt")
COMMON = frozenset(_LIST.read_text(encoding="utf-8").splitlines())
SEQUENCES = ("1234567890" * 13, "abcdefghijklmnopqrstuvwxyz" * 5)


def is_common(password: str) -> bool:
    value = password.casefold()
    repeated = any(
        len(value) % size == 0 and value == value[:size] * (len(value) // size)
        for size in range(1, 5)
    )
    sequence = any(value in text or value in text[::-1] for text in SEQUENCES)
    return repeated or sequence or value in COMMON
