"""Envio de e-mail pela Resend. Sem chave, fora de produção, é impresso no terminal."""

import json
import logging
import sys
import urllib.request
from typing import Protocol

from app.core.logging import log

RESEND_URL = "https://api.resend.com/emails"
TIMEOUT_SECONDS = 5  # RNF-12


class Mailer(Protocol):
    def send(self, to: str, subject: str, text: str, reply_to: str | None = None) -> bool:
        """Verdadeiro quando o e-mail saiu."""
        ...


def one_line(value: str) -> str:
    """Texto digitado por alguém, sem quebras de linha: não muda o assunto nem a mensagem."""
    return " ".join(value.split())


class ConsoleMailer:
    """Só em desenvolvimento e teste: a mensagem tem o link com o token."""

    def send(self, to: str, subject: str, text: str, reply_to: str | None = None) -> bool:
        print(f"--- e-mail para {to}: {subject}\n{text}\n---", file=sys.stdout, flush=True)
        return True


class DisabledMailer:
    """Produção sem chave: nada sai e nada é escrito, porque o texto tem token (SEC-11)."""

    def send(self, to: str, subject: str, text: str, reply_to: str | None = None) -> bool:
        log("email_not_configured", logging.WARNING)
        return False


class ResendMailer:
    def __init__(self, api_key: str, sender: str) -> None:
        self.api_key = api_key
        self.sender = sender

    def send(self, to: str, subject: str, text: str, reply_to: str | None = None) -> bool:
        body = {"from": self.sender, "to": [to], "subject": subject, "text": text}
        if reply_to:
            body["reply_to"] = reply_to
        request = urllib.request.Request(
            RESEND_URL,
            data=json.dumps(body).encode(),
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
                "User-Agent": "obraflux",
            },
        )
        try:
            urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS).close()
        except Exception as error:  # a ação já foi gravada: a pessoa pode pedir de novo
            log("email_failed", logging.ERROR, error=type(error).__name__)
            return False
        return True
