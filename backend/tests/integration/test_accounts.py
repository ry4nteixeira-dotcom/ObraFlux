"""RF-01 e RF-02: conta, sessão, confirmação de e-mail e senha nova."""

import hashlib
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from fastapi import FastAPI
from sqlalchemy import Engine, text

from app.core.errors import AppError
from tests.integration.accounts import (
    PASSWORD,
    Message,
    Outbox,
    browser,
    login,
    new_email,
    signup,
    some_ip,
    verify,
)
from tests.integration.conftest import MakeApp

HTTPS = "https://obraflux.example"


def run(engine: Engine, statement: str, **values: object) -> list[tuple]:
    with engine.begin() as connection:
        result = connection.execute(text(statement), values)
        return [tuple(row) for row in result] if result.returns_rows else []


def test_signing_up_creates_the_person_the_company_and_the_owner(identity_app: FastAPI) -> None:
    client = browser(identity_app)
    email = new_email()

    me = signup(client, email.upper())

    assert me["user"] == {
        "id": me["user"]["id"],
        "name": "Ana Souza",
        "email": email,
        "email_verified": False,
    }
    assert me["organization"]["name"] == "Reformas Souza"
    assert me["organization"]["role"] == "owner"
    assert me["organizations"] == [me["organization"]]
    assert client.get("/api/v1/me").json() == me


def test_the_session_cookie_is_protected(identity_app: FastAPI, owner_engine: Engine) -> None:
    client = browser(identity_app)
    me = signup(client)

    token = client.cookies["session"]
    response = client.post(
        "/api/v1/auth/login", json={"email": me["user"]["email"], "password": PASSWORD}
    )
    cookie = response.headers["set-cookie"].lower()

    assert "httponly" in cookie
    assert "samesite=lax" in cookie
    assert "path=/" in cookie
    assert client.cookies["session"] != token  # sessão nova a cada entrada
    stored = run(
        owner_engine, "select token_hash from sessions where user_id = :u", u=me["user"]["id"]
    )
    # só o hash vai para o banco, e a sessão anterior deste navegador deixa de existir
    assert stored == [(hashlib.sha256(client.cookies["session"].encode()).digest(),)]


def test_on_https_the_cookie_is_host_only_and_secure(make_app: MakeApp, outbox: Outbox) -> None:
    app = make_app(CLIENT_IP_HOPS="1", APP_ORIGIN=HTTPS)
    app.state.mailer = outbox
    client = browser(app, origin=HTTPS)

    response = client.post(
        "/api/v1/auth/signup",
        json={
            "name": "Ana Souza",
            "email": new_email(),
            "password": PASSWORD,
            "organization_name": "Reformas Souza",
        },
    )
    cookie = response.headers["set-cookie"]

    assert cookie.startswith("__Host-session=")
    assert "Secure" in cookie
    assert "Domain" not in cookie
    assert client.get("/api/v1/me").status_code == 200


def test_an_email_in_use_is_refused(identity_app: FastAPI, owner_engine: Engine) -> None:
    email = new_email()
    signup(browser(identity_app), email)

    response = browser(identity_app).post(
        "/api/v1/auth/signup",
        json={
            "name": "Outra",
            "email": email.upper(),
            "password": PASSWORD,
            "organization_name": "Outra empresa",
        },
    )

    assert response.status_code == 409
    assert response.json()["code"] == "email_in_use"
    found = run(owner_engine, "select count(*) from users where lower(email) = :e", e=email)
    assert found == [(1,)]


@pytest.mark.parametrize(
    ("changes", "field", "code"),
    [
        ({"password": "curta demai"}, "password", "string_too_short"),
        ({"password": "x" * 129}, "password", "string_too_long"),
        ({"password": "123456789012"}, "password", "common_password"),
        ({"password": "Password1234"}, "password", "common_password"),
        ({"password": "aaaaaaaaaaaaaa"}, "password", "common_password"),
        ({"password": "abcabcabcabcabc"}, "password", "common_password"),
        ({"email": "sem-arroba"}, "email", "string_pattern_mismatch"),
        ({"name": " a "}, "name", "string_too_short"),
        ({"organization_name": "x" * 121}, "organization_name", "string_too_long"),
        ({"role": "owner"}, "role", "extra_forbidden"),
    ],
)
def test_bad_signup_points_at_the_field(
    identity_app: FastAPI, changes: dict[str, str], field: str, code: str
) -> None:
    body = {
        "name": "Ana Souza",
        "email": new_email(),
        "password": PASSWORD,
        "organization_name": "Reformas Souza",
    } | changes

    response = browser(identity_app).post("/api/v1/auth/signup", json=body)

    assert response.status_code == 422, response.text
    assert response.json()["errors"] == [{"field": field, "code": code}]


def test_the_confirmation_link_works_once(identity_app: FastAPI, outbox: Outbox) -> None:
    client = browser(identity_app)
    email = signup(client)["user"]["email"]
    token = outbox.last(email).token

    first = client.post("/api/v1/auth/verify-email", json={"token": token})
    second = client.post("/api/v1/auth/verify-email", json={"token": token})

    assert first.status_code == 204
    assert client.get("/api/v1/me").json()["user"]["email_verified"] is True
    assert second.status_code == 404
    assert second.json()["code"] == "invalid_token"


def test_the_confirmation_link_expires(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    client = browser(identity_app)
    me = signup(client)
    run(
        owner_engine,
        "update user_tokens set expires_at = now() - interval '1 second' where user_id = :u",
        u=me["user"]["id"],
    )

    response = client.post(
        "/api/v1/auth/verify-email", json={"token": outbox.last(me["user"]["email"]).token}
    )

    assert response.status_code == 404


def test_links_come_from_app_origin_never_from_the_host_header(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    client = browser(identity_app)
    email = new_email()

    client.post(
        "/api/v1/auth/signup",
        headers={"Host": "golpe.example"},
        json={
            "name": "Ana Souza",
            "email": email,
            "password": PASSWORD,
            "organization_name": "Reformas Souza",
        },
    )

    text_ = outbox.last(email).text
    assert "http://localhost:5173/confirmar-email#" in text_
    assert "golpe.example" not in text_


def test_the_email_goes_out_only_after_the_commit(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    seen: list[int] = []

    def look(message: Message) -> None:
        found = run(owner_engine, "select count(*) from users where email = :e", e=message.to)
        seen.append(found[0][0])

    outbox.on_send = look

    signup(browser(identity_app))

    assert seen == [1]


def test_logging_in(identity_app: FastAPI) -> None:
    email = signup(browser(identity_app))["user"]["email"]
    client = browser(identity_app)

    response = login(client, email.upper())

    assert response.status_code == 200
    assert response.json()["organization"]["role"] == "owner"
    assert client.get("/api/v1/me").status_code == 200


def test_a_wrong_password_and_an_unknown_email_look_the_same(identity_app: FastAPI) -> None:
    email = signup(browser(identity_app))["user"]["email"]

    wrong = login(browser(identity_app), email, "outra senha qualquer")
    unknown = login(browser(identity_app), new_email(), "outra senha qualquer")

    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() | {"request_id": ""} == unknown.json() | {"request_id": ""}
    assert wrong.json()["code"] == "invalid_credentials"
    assert "set-cookie" not in wrong.headers


def test_too_many_attempts_lock_the_account_for_a_while(
    identity_app: FastAPI, owner_engine: Engine
) -> None:
    email = signup(browser(identity_app))["user"]["email"]
    for _ in range(10):
        assert login(browser(identity_app), email, "errada errada errada").status_code == 401

    blocked = login(browser(identity_app), email)

    assert blocked.status_code == 429
    assert blocked.json()["code"] == "too_many_attempts"
    assert blocked.headers["retry-after"] == "900"
    # quinze minutos depois, a conta volta
    run(owner_engine, "update auth_throttle set window_start = window_start - interval '16 min'")
    assert login(browser(identity_app), email).status_code == 200


def test_attempts_while_blocked_do_not_extend_the_block(
    identity_app: FastAPI, owner_engine: Engine
) -> None:
    email = signup(browser(identity_app))["user"]["email"]
    for _ in range(10):
        login(browser(identity_app), email, "errada errada errada")
    run(owner_engine, "update auth_throttle set window_start = window_start - interval '14 min'")
    for _ in range(3):
        assert login(browser(identity_app), email).status_code == 429

    run(owner_engine, "update auth_throttle set window_start = window_start - interval '2 min'")

    assert login(browser(identity_app), email).status_code == 200


def test_the_ip_limit_ignores_what_the_visitor_writes(identity_app: FastAPI) -> None:
    proxy_saw = some_ip()

    def attempt(number: int) -> int:
        # o visitante inventa a primeira parte; o proxy acrescenta a última
        client = browser(identity_app, ip=f"{some_ip()}, {proxy_saw}")
        return login(client, new_email(), "errada errada errada").status_code

    statuses = [attempt(number) for number in range(31)]

    assert statuses == [401] * 30 + [429]


def test_signup_is_limited_by_ip(identity_app: FastAPI) -> None:
    ip = some_ip()
    for _ in range(5):
        signup(browser(identity_app, ip=ip))

    response = browser(identity_app, ip=ip).post(
        "/api/v1/auth/signup",
        json={
            "name": "Ana Souza",
            "email": new_email(),
            "password": PASSWORD,
            "organization_name": "Reformas Souza",
        },
    )

    assert response.status_code == 429
    assert response.headers["retry-after"] == "3600"


def test_logging_out_ends_the_session_on_the_server(identity_app: FastAPI) -> None:
    client = browser(identity_app)
    signup(client)
    token = client.cookies["session"]

    response = client.post("/api/v1/auth/logout")
    client.cookies.set("session", token)

    assert response.status_code == 204
    assert client.get("/api/v1/me").status_code == 401


@pytest.mark.parametrize(
    "change",
    [
        "last_seen_at = now() - interval '7 days 1 minute'",
        "expires_at = now() - interval '1 second'",
    ],
)
def test_an_old_session_stops_working(
    identity_app: FastAPI, owner_engine: Engine, change: str
) -> None:
    client = browser(identity_app)
    me = signup(client)
    # a condição vem da lista acima
    run(owner_engine, f"update sessions set {change} where user_id = :u", u=me["user"]["id"])  # noqa: S608

    response = client.get("/api/v1/me")

    assert response.status_code == 401
    assert response.json()["code"] == "unauthenticated"


@pytest.mark.parametrize("path", ["/api/v1/me"])
def test_without_a_session_the_answer_is_401(identity_app: FastAPI, path: str) -> None:
    assert browser(identity_app).get(path).status_code == 401


def test_asking_for_a_new_password_answers_the_same_for_anyone(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    email = signup(browser(identity_app))["user"]["email"]
    unknown = new_email()

    known = browser(identity_app).post("/api/v1/auth/forgot-password", json={"email": email})
    other = browser(identity_app).post("/api/v1/auth/forgot-password", json={"email": unknown})

    assert (known.status_code, known.content) == (other.status_code, other.content) == (202, b"")
    assert "/redefinir-senha#" in outbox.last(email).text
    assert [message for message in outbox.messages if message.to == unknown] == []


def test_a_new_password_ends_every_session(identity_app: FastAPI, outbox: Outbox) -> None:
    old = browser(identity_app)
    email = signup(old)["user"]["email"]
    client = browser(identity_app)
    client.post("/api/v1/auth/forgot-password", json={"email": email})
    body = {"token": outbox.last(email).token, "password": "outra senha bem longa"}

    first = client.post("/api/v1/auth/reset-password", json=body)
    second = client.post("/api/v1/auth/reset-password", json=body)

    assert first.status_code == 204
    assert second.status_code == 404
    assert old.get("/api/v1/me").status_code == 401
    assert login(browser(identity_app), email).status_code == 401
    assert login(browser(identity_app), email, "outra senha bem longa").status_code == 200


def test_the_confirmation_token_cannot_reset_the_password(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    client = browser(identity_app)
    email = signup(client)["user"]["email"]

    response = client.post(
        "/api/v1/auth/reset-password",
        json={"token": outbox.last(email).token, "password": "outra senha bem longa"},
    )

    assert response.status_code == 404


def test_the_confirmation_can_be_sent_again(identity_app: FastAPI, outbox: Outbox) -> None:
    client = browser(identity_app)
    email = signup(client)["user"]["email"]

    response = client.post("/api/v1/auth/resend-verification")
    verify(client, outbox, email)

    assert response.status_code == 202
    assert len([message for message in outbox.messages if message.to == email]) == 2
    # já confirmado: não há o que reenviar
    client.post("/api/v1/auth/resend-verification")
    assert len([message for message in outbox.messages if message.to == email]) == 2


def test_nothing_personal_reaches_the_log(
    identity_app: FastAPI, outbox: Outbox, caplog: pytest.LogCaptureFixture
) -> None:
    client = browser(identity_app)
    with caplog.at_level(logging.INFO, logger="obraflux"):
        email = signup(client)["user"]["email"]
        verify(client, outbox, email)
        login(client, email, "errada errada errada")

    log = "\n".join(str(record.__dict__) for record in caplog.records)
    for secret in (email, PASSWORD, outbox.last(email).token, client.cookies["session"]):
        assert secret not in log


def test_parallel_attempts_cannot_slip_past_the_limit(identity_app: FastAPI) -> None:
    throttle = identity_app.state.throttle
    value = new_email()

    def attempt(_: int) -> bool:
        try:
            throttle.check("teste:paralelo", value, 3, timedelta(minutes=15))
        except AppError:
            return False
        return True

    with ThreadPoolExecutor(max_workers=8) as pool:
        passed = sum(pool.map(attempt, range(24)))

    assert passed == 3


def test_a_new_password_cancels_the_other_reset_links(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    client = browser(identity_app)
    email = signup(client)["user"]["email"]
    client.post("/api/v1/auth/forgot-password", json={"email": email})
    older = outbox.last(email).token
    client.post("/api/v1/auth/forgot-password", json={"email": email})
    newer = outbox.last(email).token

    def reset(token: str) -> int:
        body = {"token": token, "password": "parede amarela de maio"}
        return client.post("/api/v1/auth/reset-password", json=body).status_code

    assert reset(newer) == 204
    assert reset(older) == 404
