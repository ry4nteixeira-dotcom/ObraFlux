"""Senhas com Argon2id (SEC-05, SEC-26) e tokens aleatórios (SEC-04)."""

import hashlib
import secrets
import threading

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

# 19 MiB, 2 iterações, paralelismo 1
_hasher = PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1)
# cada cálculo usa 19 MiB: no máximo quatro de cada vez (SEC-26)
_slots = threading.BoundedSemaphore(4)


def hash_password(password: str) -> str:
    with _slots:
        return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        with _slots:
            return _hasher.verify(password_hash, password)
    except (VerificationError, ValueError):  # senha errada ou hash danificado
        return False


# e-mail desconhecido também calcula uma senha, para o tempo não revelar quem tem conta
UNKNOWN_USER_HASH = _hasher.hash(secrets.token_urlsafe(32))


def new_token() -> str:
    """256 bits. Vai no cookie ou no link; o banco guarda só o hash."""
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()
