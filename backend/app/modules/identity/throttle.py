"""Limite de tentativas gravado no banco (SEC-06, SEC-22).

Usa uma transação própria: a tentativa conta mesmo quando o pedido é recusado e desfeito.
"""

import hashlib
import hmac
from datetime import timedelta

from sqlalchemy import Engine, text

from app.core.errors import AppError

# um pedido de cada vez por chave: senão, pedidos simultâneos contariam o mesmo total
LOCK = text("select pg_advisory_xact_lock(:lock)")
FORGET = text("delete from auth_throttle where key_hash = :key and window_start <= now() - :window")
COUNT = text("select coalesce(sum(attempts), 0) from auth_throttle where key_hash = :key")
ADD = text(
    "insert into auth_throttle (key_hash, window_start) values (:key, now()) "
    "on conflict (key_hash, window_start) do update set attempts = auth_throttle.attempts + 1"
)


class Throttle:
    def __init__(self, engine: Engine, secret: str) -> None:
        self.engine = engine
        self.secret = secret.encode()

    def check(
        self,
        action: str,
        value: str,
        limit: int,
        window: timedelta,
        code: str = "too_many_attempts",
    ) -> None:
        """Conta uma tentativa, ou recusa. Quem está bloqueado não estende o próprio bloqueio."""
        key = hmac.new(self.secret, f"{action}:{value}".encode(), hashlib.sha256).digest()
        with self.engine.begin() as connection:
            connection.execute(LOCK, {"lock": int.from_bytes(key[:8], "big", signed=True)})
            connection.execute(FORGET, {"key": key, "window": window})
            if connection.execute(COUNT, {"key": key}).scalar_one() >= limit:
                retry = str(int(window.total_seconds()))
                raise AppError(429, code, headers={"Retry-After": retry})
            connection.execute(ADD, {"key": key})
