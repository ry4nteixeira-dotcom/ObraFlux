"""Segunda etapa na entrada (SEC-28). É opcional: cada pessoa liga a sua."""

import base64
import time
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from app.core import totp
from scripts import two_factor_off
from tests.integration.accounts import PASSWORD, Outbox, Person, browser, login, owner
from tests.integration.builders import ok

LOGIN = "/api/v1/auth/login"
BASE = "/api/v1/me/two-factor"


def app_code(secret: str, steps_ahead: int = 0) -> str:
    """O que o aplicativo da pessoa mostraria."""
    step = int(time.time()) // 30 + steps_ahead
    return totp.code_at(base64.b32decode(secret), step)


def turn_on(person: Person) -> tuple[str, list[str]]:
    secret = ok(person.client.post(f"{BASE}/setup", json={"password": PASSWORD}))["secret"]
    # o código anterior vale, e deixa o atual livre para a entrada seguinte
    answer = person.client.post(f"{BASE}/enable", json={"code": app_code(secret, -1)})
    return secret, ok(answer)["recovery_codes"]


def enter(app: FastAPI, person: Person, **extra: str) -> tuple[TestClient, int, str | None]:
    client = browser(app)
    body = {"email": person.email, "password": PASSWORD} | extra
    response = client.post(LOGIN, json=body)
    return client, response.status_code, response.json().get("code")


def test_nothing_changes_for_who_did_not_turn_it_on(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    assert ok(boss.client.get(BASE)) == {"enabled": False, "recovery_codes_left": 0}
    assert login(browser(identity_app), boss.email).status_code == 200


def test_starting_asks_for_the_password_and_changes_nothing_yet(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    refused = boss.client.post(f"{BASE}/setup", json={"password": "outra senha qualquer"})
    assert refused.status_code == 422
    assert refused.json()["errors"][0] == {"field": "password", "code": "wrong_password"}

    answer = ok(boss.client.post(f"{BASE}/setup", json={"password": PASSWORD}))
    address = urlsplit(answer["uri"])
    assert (address.scheme, address.netloc) == ("otpauth", "totp")
    assert parse_qs(address.query)["secret"] == [answer["secret"]]
    # sem confirmar um código, a entrada continua só com a senha
    assert login(browser(identity_app), boss.email).status_code == 200


def test_after_turning_on_the_password_alone_is_not_enough(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    secret, codes = turn_on(boss)
    assert len(set(codes)) == 8
    assert ok(boss.client.get(BASE)) == {"enabled": True, "recovery_codes_left": 8}

    client, status, code = enter(identity_app, boss)
    assert (status, code) == (401, "second_factor_required")
    assert client.get("/api/v1/me").status_code == 401
    assert enter(identity_app, boss, code="000000")[1:] == (401, "invalid_second_factor")
    client, status, _ = enter(identity_app, boss, code=app_code(secret))
    assert status == 200 and client.get("/api/v1/me").status_code == 200


def test_a_wrong_password_never_reveals_the_second_step(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    turn_on(boss)
    refused = login(browser(identity_app), boss.email, "outra senha qualquer")
    assert refused.json()["code"] == "invalid_credentials"


def test_a_code_works_only_once(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    secret, _ = turn_on(boss)
    code = app_code(secret)
    assert enter(identity_app, boss, code=code)[1] == 200
    assert enter(identity_app, boss, code=code)[1:] == (401, "invalid_second_factor")


def test_a_recovery_code_enters_once(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    _, codes = turn_on(boss)
    typed = codes[0].upper().replace("-", " ")  # como a pessoa copiaria do papel
    assert enter(identity_app, boss, code=typed)[1] == 200
    assert enter(identity_app, boss, code=codes[0])[1] == 401
    assert ok(boss.client.get(BASE))["recovery_codes_left"] == 7


def test_guessing_the_code_is_blocked(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    secret, _ = turn_on(boss)
    for _attempt in range(5):
        assert enter(identity_app, boss, code="000000")[1] == 401
    assert enter(identity_app, boss, code=app_code(secret))[1] == 429


def test_turning_on_ends_the_other_sessions(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    elsewhere = browser(identity_app)
    assert login(elsewhere, boss.email).status_code == 200
    turn_on(boss)
    assert elsewhere.get("/api/v1/me").status_code == 401
    assert boss.client.get("/api/v1/me").status_code == 200


def test_a_new_password_does_not_turn_it_off(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    turn_on(boss)
    client = browser(identity_app)
    client.post("/api/v1/auth/forgot-password", json={"email": boss.email})
    new = {"token": outbox.last(boss.email).token, "password": "janela verde de setembro"}
    assert client.post("/api/v1/auth/reset-password", json=new).status_code == 204
    refused = login(client, boss.email, "janela verde de setembro")
    assert refused.json()["code"] == "second_factor_required"


def test_turning_off_asks_for_password_and_code(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    secret, _ = turn_on(boss)
    wrong = {"password": PASSWORD, "code": "000000"}
    refused = boss.client.post(f"{BASE}/disable", json=wrong)
    assert refused.json()["errors"][0] == {"field": "code", "code": "invalid_code"}
    right = {"password": PASSWORD, "code": app_code(secret)}
    assert boss.client.post(f"{BASE}/disable", json=right).status_code == 204
    assert ok(boss.client.get(BASE)) == {"enabled": False, "recovery_codes_left": 0}
    assert login(browser(identity_app), boss.email).status_code == 200


def test_it_cannot_be_started_again_while_on(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    turn_on(boss)
    refused = boss.client.post(f"{BASE}/setup", json={"password": PASSWORD})
    assert refused.status_code == 409


def test_the_database_holds_no_secret_and_no_code(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    secret, codes = turn_on(boss)
    with owner_engine.connect() as db:
        stored = db.execute(
            text(
                "select to_jsonb(u)::text || coalesce((select string_agg(to_jsonb(r)::text, '') "
                "from user_recovery_codes r where r.user_id = u.id), '') "
                "from users u where u.email = :email"
            ),
            {"email": boss.email},
        ).scalar_one()
        actions = (
            db.execute(
                text("select action from audit_log where organization_id = :c"),
                {"c": boss.me["organization"]["id"]},
            )
            .scalars()
            .all()
        )
    assert secret not in stored and base64.b32decode(secret).hex() not in stored
    for code in codes:
        assert code not in stored and code.replace("-", "") not in stored
    assert "user.two_factor_enabled" in actions


def test_the_owner_of_the_database_can_turn_it_off_for_who_lost_everything(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    turn_on(boss)
    two_factor_off.run(owner_engine, boss.email.upper())
    assert login(browser(identity_app), boss.email).status_code == 200
    with pytest.raises(two_factor_off.UnknownAccount):
        two_factor_off.run(owner_engine, "ninguem@exemplo.com")
