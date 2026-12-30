"""Token de link público: sai do registro e de um nonce, e o banco só guarda o hash (SEC-10)."""

import base64
import hashlib
import hmac
import secrets
from uuid import UUID


class PublicLinks:
    """Trocar o nonce revoga o link; quem lê o banco não consegue montá-lo sem a chave."""

    def __init__(self, secret: str) -> None:
        self.secret = secret.encode()

    @staticmethod
    def new_nonce() -> bytes:
        return secrets.token_bytes(16)

    def token(self, record: UUID, nonce: bytes) -> str:
        digest = hmac.new(self.secret, record.bytes + nonce, hashlib.sha256).digest()
        return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()
