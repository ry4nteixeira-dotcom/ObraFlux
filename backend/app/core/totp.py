"""Código do aplicativo autenticador (RFC 6238) e o segredo de cada pessoa (SEC-28).

O segredo sai da chave do servidor e de um nonce: o banco guarda só o nonce, então quem o
lê não gera códigos. Trocar a chave desliga os autenticadores já ligados; os códigos de
recuperação continuam valendo.
"""

import base64
import hashlib
import hmac
import secrets
from urllib.parse import quote, urlencode
from uuid import UUID

STEP = 30  # segundos, como os aplicativos esperam


def code_at(secret: bytes, step: int) -> str:
    digest = hmac.new(secret, step.to_bytes(8, "big"), hashlib.sha1).digest()
    start = digest[-1] & 0x0F
    number = int.from_bytes(digest[start : start + 4], "big") & 0x7FFFFFFF
    return f"{number % 1_000_000:06d}"


def matching_step(secret: bytes, code: str, now: float) -> int | None:
    """O passo do código, com um de folga para o relógio do telefone; ou nada."""
    current = int(now) // STEP
    for step in (current - 1, current, current + 1):
        if hmac.compare_digest(code_at(secret, step).encode(), code.encode()):
            return step
    return None


class TwoFactor:
    def __init__(self, key: str) -> None:
        self.key = key.encode()

    @staticmethod
    def new_nonce() -> bytes:
        return secrets.token_bytes(16)

    def secret(self, person: UUID, nonce: bytes) -> bytes:
        # o prefixo separa este uso da chave do uso nos links de proposta
        return hmac.new(self.key, b"totp:" + person.bytes + nonce, hashlib.sha256).digest()[:20]

    @staticmethod
    def readable(secret: bytes) -> str:
        return base64.b32encode(secret).decode()

    def uri(self, secret: bytes, email: str) -> str:
        """O endereço que o aplicativo autenticador abre."""
        query = urlencode({"secret": self.readable(secret), "issuer": "ObraFlux"})
        return f"otpauth://totp/{quote(f'ObraFlux:{email}')}?{query}"
