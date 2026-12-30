"""Apoio aos testes de identidade: um navegador por pessoa e uma caixa de saída de e-mail."""

import re
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.integration.conftest import ORIGIN

PASSWORD = "telhado azul de agosto"


@dataclass
class Message:
    to: str
    subject: str
    text: str
    reply_to: str | None = None

    @property
    def token(self) -> str:
        found = re.search(r"#([A-Za-z0-9_-]{20,})", self.text)
        assert found, self.text
        return found.group(1)


@dataclass
class Outbox:
    messages: list[Message] = field(default_factory=list)
    on_send: Callable[[Message], None] | None = None
    works: bool = True

    def send(self, to: str, subject: str, text: str, reply_to: str | None = None) -> bool:
        if not self.works:
            return False
        message = Message(to, subject, text, reply_to)
        self.messages.append(message)
        if self.on_send:
            self.on_send(message)
        return True

    def last(self, to: str) -> Message:
        return [message for message in self.messages if message.to == to][-1]


def some_ip() -> str:
    raw = uuid.uuid4().bytes
    return f"10.{raw[0]}.{raw[1]}.{raw[2]}"


def new_email() -> str:
    return f"pessoa-{uuid.uuid4().hex[:12]}@exemplo.com"


def browser(app: FastAPI, ip: str | None = None, origin: str = ORIGIN) -> TestClient:
    """Um navegador com cookies próprios e um IP próprio, para o limite não misturar testes."""
    base = origin if origin.startswith("https") else "http://testserver"
    return TestClient(
        app,
        base_url=base,
        raise_server_exceptions=False,
        headers={"Origin": origin, "X-Forwarded-For": ip or some_ip()},
    )


def signup(client: TestClient, email: str | None = None, **changes: Any) -> dict[str, Any]:
    body = {
        "name": "Ana Souza",
        "email": email or new_email(),
        "password": PASSWORD,
        "organization_name": "Reformas Souza",
    } | changes
    response = client.post("/api/v1/auth/signup", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def login(client: TestClient, email: str, password: str = PASSWORD) -> Any:
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def verify(client: TestClient, outbox: Outbox, email: str) -> None:
    token = outbox.last(email).token
    assert client.post("/api/v1/auth/verify-email", json={"token": token}).status_code == 204


@dataclass
class Person:
    client: TestClient
    email: str
    me: dict[str, Any]

    def refresh(self) -> dict[str, Any]:
        self.me = self.client.get("/api/v1/me").json()
        return self.me


def owner(app: FastAPI, outbox: Outbox, company: str = "Reformas Souza") -> Person:
    """Proprietário com o e-mail confirmado, pronto para convidar."""
    client = browser(app)
    me = signup(client, organization_name=company)
    email = me["user"]["email"]
    verify(client, outbox, email)
    person = Person(client, email, me)
    person.refresh()
    return person


def invite(inviter: Person, email: str, role: str = "manager") -> Any:
    return inviter.client.post("/api/v1/invitations", json={"email": email, "role": role})


def member(app: FastAPI, outbox: Outbox, inviter: Person, role: str) -> Person:
    """Convida e aceita, sem conta anterior."""
    email = new_email()
    assert invite(inviter, email, role).status_code == 201
    client = browser(app)
    response = client.post(
        "/api/v1/invitations/accept",
        json={"token": outbox.last(email).token, "name": f"Pessoa {role}", "password": PASSWORD},
    )
    assert response.status_code == 200, response.text
    return Person(client, email, response.json())


def membership_id(admin: Person, email: str) -> str:
    items = admin.client.get("/api/v1/members").json()["items"]
    return next(item["id"] for item in items if item["email"] == email)
