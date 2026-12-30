"""Código de 6 dígitos do aplicativo autenticador (RFC 6238, SEC-28)."""

import base64
from uuid import uuid4

from app.core.totp import TwoFactor, code_at, matching_step

# o segredo dos exemplos da RFC 6238
SECRET = b"12345678901234567890"


def test_the_code_matches_the_published_examples() -> None:
    assert code_at(SECRET, 59 // 30) == "287082"
    assert code_at(SECRET, 1111111109 // 30) == "081804"
    assert code_at(SECRET, 2000000000 // 30) == "279037"


def test_one_step_of_clock_difference_is_accepted() -> None:
    step = 1111111109 // 30
    now = step * 30 + 5
    for near in (step - 1, step, step + 1):
        assert matching_step(SECRET, code_at(SECRET, near), now) == near
    for far in (step - 2, step + 2):
        assert matching_step(SECRET, code_at(SECRET, far), now) is None
    assert matching_step(SECRET, "abcdef", now) is None
    assert matching_step(SECRET, "１２３４５６", now) is None


def test_the_secret_depends_on_the_key_the_person_and_the_nonce() -> None:
    keys = TwoFactor("k" * 32)
    person, nonce = uuid4(), keys.new_nonce()
    secret = keys.secret(person, nonce)
    assert secret == keys.secret(person, nonce) and len(secret) == 20
    assert secret != keys.secret(uuid4(), nonce)
    assert secret != keys.secret(person, keys.new_nonce())
    assert secret != TwoFactor("z" * 32).secret(person, nonce)
    assert base64.b32decode(keys.readable(secret)) == secret
