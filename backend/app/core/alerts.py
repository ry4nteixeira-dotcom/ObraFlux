"""Aviso por e-mail quando algo quebra em produção. Sem ALERT_EMAIL, não faz nada."""

import threading
import time

from app.core.email import Mailer

QUIET = 3600  # um aviso por hora basta, e não gasta a cota de e-mail


class ErrorAlert:
    def __init__(self, to: str | None) -> None:
        self.to = to
        self._sent_at = -float(QUIET)
        self._lock = threading.Lock()

    def due(self) -> bool:
        if not self.to:
            return False
        with self._lock:
            now = time.monotonic()
            if now - self._sent_at < QUIET:
                return False
            self._sent_at = now
            return True

    def send(self, mailer: Mailer, request_id: str, error: str) -> None:
        """Só o tipo e o código do pedido: a mensagem do erro pode ter dado pessoal (SEC-11)."""
        assert self.to
        mailer.send(
            self.to,
            "ObraFlux: erro no sistema",
            f"Um pedido terminou em erro inesperado.\n\nTipo: {error}\n"
            f"Código do pedido: {request_id}\n\n"
            "Procure este código nos logs do Render. Outros erros na próxima hora não avisam.",
        )
