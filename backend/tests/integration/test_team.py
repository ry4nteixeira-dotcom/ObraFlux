"""RF-03 e RF-04: empresa, pessoas, papéis e convites."""

from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import Engine, text

from tests.integration.accounts import (
    PASSWORD,
    Outbox,
    browser,
    invite,
    login,
    member,
    membership_id,
    new_email,
    owner,
    signup,
)


def open_link(app: FastAPI, token: str) -> Any:
    """O token vai no corpo, para não aparecer em log de acesso (SEC-11)."""
    return browser(app).post("/api/v1/public/invitations", json={"token": token})


def run(engine: Engine, statement: str, **values: object) -> list[tuple]:
    with engine.begin() as connection:
        result = connection.execute(text(statement), values)
        return [tuple(row) for row in result] if result.returns_rows else []


def actions(engine: Engine, organization: str) -> list[str]:
    rows = run(
        engine,
        "select action from audit_log where organization_id = :o order by id",
        o=organization,
    )
    return [row[0] for row in rows]


# empresa


def test_the_owner_edits_the_company_data(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)

    response = boss.client.patch(
        "/api/v1/organization",
        json={"name": "  Souza Obras ", "document": "12345678000190", "phone": "(11) 90000-0000"},
    )

    assert response.status_code == 200
    assert response.json() == {
        "id": boss.me["organization"]["id"],
        "name": "Souza Obras",
        "document": "12345678000190",
        "phone": "(11) 90000-0000",
        "email": None,
    }
    assert boss.client.get("/api/v1/organization").json() == response.json()
    cleared = boss.client.patch("/api/v1/organization", json={"phone": None}).json()
    assert (cleared["phone"], cleared["name"]) == (None, "Souza Obras")


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"name": "a"}, "name"),
        ({"name": None}, "name"),
        ({"document": "1" * 21}, "document"),
        ({"phone": "1" * 31}, "phone"),
        ({"email": "errado"}, "email"),
        ({"timezone": "UTC"}, "timezone"),
    ],
)
def test_bad_company_data_points_at_the_field(
    identity_app: FastAPI, outbox: Outbox, body: dict[str, object], field: str
) -> None:
    response = owner(identity_app, outbox).client.patch("/api/v1/organization", json=body)

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == field


# convites


def test_inviting_needs_a_confirmed_email(identity_app: FastAPI) -> None:
    client = browser(identity_app)
    signup(client)

    response = client.post("/api/v1/invitations", json={"email": new_email(), "role": "manager"})

    assert response.status_code == 403
    assert response.json()["code"] == "email_not_verified"


def test_an_invitation_is_sent_and_listed(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    email = new_email()

    response = invite(boss, email.upper(), "field")

    assert response.status_code == 201
    assert response.json()["email"] == email
    assert response.json()["role"] == "field"
    assert response.json()["expired"] is False
    assert "http://localhost:5173/convite#" in outbox.last(email).text
    assert "Reformas Souza" in outbox.last(email).text
    listed = boss.client.get("/api/v1/invitations").json()["items"]
    assert [item["email"] for item in listed] == [email]


def test_nobody_is_invited_as_owner(identity_app: FastAPI, outbox: Outbox) -> None:
    response = invite(owner(identity_app, outbox), new_email(), "owner")

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "role"


def test_a_pending_invitation_is_not_repeated(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    email = new_email()
    invite(boss, email)

    response = invite(boss, email)

    assert response.status_code == 409
    assert response.json()["code"] == "invitation_pending"


def test_repeating_the_same_send_does_not_duplicate(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    body = {"id": "0f9c41d2-7a3b-4c1e-9a55-000000000001", "email": new_email(), "role": "field"}
    body["id"] = body["id"][:-12] + body["email"].split("@")[0][-12:]

    first = boss.client.post("/api/v1/invitations", json=body)
    second = boss.client.post("/api/v1/invitations", json=body)

    assert (first.status_code, second.status_code) == (201, 409)
    assert second.json()["code"] == "already_exists"


def test_a_member_is_not_invited_again(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    worker = member(identity_app, outbox, boss, "field")

    response = invite(boss, worker.email)

    assert response.status_code == 409
    assert response.json()["code"] == "already_member"


def test_a_revoked_invitation_stops_working(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    email = new_email()
    invitation = invite(boss, email).json()

    revoked = boss.client.post(f"/api/v1/invitations/{invitation['id']}/revoke")
    opened = open_link(identity_app, outbox.last(email).token)

    assert revoked.status_code == 204
    assert opened.status_code == 404
    assert boss.client.get("/api/v1/invitations").json()["items"] == []


def test_an_expired_invitation_can_be_sent_again(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    email = new_email()
    invite(boss, email)
    token = outbox.last(email).token
    run(
        owner_engine,
        "update invitations set expires_at = now() - interval '1 second' where email = :e",
        e=email,
    )

    listed = boss.client.get("/api/v1/invitations").json()["items"]
    opened = open_link(identity_app, token)
    again = invite(boss, email)

    assert listed[0]["expired"] is True
    assert opened.status_code == 404
    assert again.status_code == 201


def test_invitations_last_seven_days(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    email = new_email()
    invite(boss, email)

    found = run(
        owner_engine,
        "select round(extract(epoch from expires_at - created_at) / 3600) from invitations "
        "where email = :e",
        e=email,
    )

    assert found == [(168,)]


def test_the_company_has_a_daily_email_quota(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    for _ in range(20):
        assert invite(boss, new_email()).status_code == 201

    response = invite(boss, new_email())

    assert response.status_code == 429
    assert response.json()["code"] == "email_quota"


def test_opening_an_invitation_shows_who_invited(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    email = new_email()
    invite(boss, email, "admin")

    response = open_link(identity_app, outbox.last(email).token)

    assert response.json() == {
        "organization_name": "Reformas Souza",
        "email": email,
        "role": "admin",
        "has_account": False,
    }


def test_accepting_without_an_account_joins_without_a_new_company(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)

    worker = member(identity_app, outbox, boss, "field")

    assert worker.me["user"]["email_verified"] is True
    assert worker.me["organization"]["id"] == boss.me["organization"]["id"]
    assert worker.me["organizations"] == [worker.me["organization"]]
    assert worker.me["organization"]["role"] == "field"
    assert "membership.joined" in actions(owner_engine, boss.me["organization"]["id"])


def test_accepting_asks_for_name_and_password(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    email = new_email()
    invite(boss, email)

    response = browser(identity_app).post(
        "/api/v1/invitations/accept", json={"token": outbox.last(email).token}
    )

    assert response.status_code == 422
    assert [error["field"] for error in response.json()["errors"]] == ["name", "password"]


def test_an_invitation_works_once(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    worker = member(identity_app, outbox, boss, "field")

    response = browser(identity_app).post(
        "/api/v1/invitations/accept",
        json={"token": outbox.last(worker.email).token, "name": "Outra", "password": PASSWORD},
    )

    assert response.status_code == 404
    assert response.json()["code"] == "invalid_token"


def test_an_existing_account_must_sign_in_to_accept(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    other = owner(identity_app, outbox, "Outra Empresa")
    invite(boss, other.email, "admin")
    token = outbox.last(other.email).token

    stranger = browser(identity_app)
    without_session = stranger.post(
        "/api/v1/invitations/accept", json={"token": token, "name": "X y", "password": PASSWORD}
    )
    login(stranger, other.email)
    with_session = stranger.post("/api/v1/invitations/accept", json={"token": token})

    assert without_session.status_code == 409
    assert without_session.json()["code"] == "login_required"
    assert with_session.status_code == 200
    assert with_session.json()["organization"] == {
        "id": boss.me["organization"]["id"],
        "name": "Reformas Souza",
        "role": "admin",
    }
    assert len(with_session.json()["organizations"]) == 2


def test_an_invitation_only_fits_its_own_email(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    other = owner(identity_app, outbox, "Outra Empresa")
    email = new_email()
    invite(boss, email)

    response = other.client.post(
        "/api/v1/invitations/accept", json={"token": outbox.last(email).token}
    )

    assert response.status_code == 403
    assert response.json()["code"] == "email_mismatch"
    assert len(other.refresh()["organizations"]) == 1


# pessoas


def test_the_member_list_is_paginated(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    worker = member(identity_app, outbox, boss, "field")

    first = boss.client.get("/api/v1/members?page_size=1").json()
    second = boss.client.get("/api/v1/members?page_size=1&page=2").json()

    assert (first["total"], first["page"], first["page_size"]) == (2, 1, 1)
    assert first["items"][0]["email"] == boss.email
    assert first["items"][0]["is_you"] is True
    assert second["items"][0] == {
        "id": second["items"][0]["id"],
        "name": "Pessoa field",
        "email": worker.email,
        "role": "field",
        "disabled": False,
        "is_you": False,
    }
    assert boss.client.get("/api/v1/members?page_size=101").status_code == 422


def test_changing_a_role_is_audited(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    worker = member(identity_app, outbox, boss, "field")
    target = membership_id(boss, worker.email)

    response = boss.client.patch(f"/api/v1/members/{target}", json={"role": "manager"})

    assert response.status_code == 200
    assert response.json()["role"] == "manager"
    assert worker.refresh()["organization"]["role"] == "manager"
    assert "membership.role_changed" in actions(owner_engine, boss.me["organization"]["id"])


def test_removing_someone_cuts_access_on_the_next_request(
    identity_app: FastAPI, outbox: Outbox, owner_engine: Engine
) -> None:
    boss = owner(identity_app, outbox)
    admin = member(identity_app, outbox, boss, "admin")
    assert admin.client.get("/api/v1/members").status_code == 200
    target = membership_id(boss, admin.email)

    boss.client.patch(f"/api/v1/members/{target}", json={"disabled": True})

    assert admin.client.get("/api/v1/members").status_code == 403
    assert admin.refresh()["organization"] is None
    assert admin.me["organizations"] == []
    assert "membership.disabled" in actions(owner_engine, boss.me["organization"]["id"])
    boss.client.patch(f"/api/v1/members/{target}", json={"disabled": False})
    assert admin.client.get("/api/v1/members").status_code == 200


@pytest.mark.parametrize("body", [{"role": "field"}, {"disabled": True}])
def test_the_owner_cannot_be_changed(
    identity_app: FastAPI, outbox: Outbox, body: dict[str, object]
) -> None:
    boss = owner(identity_app, outbox)
    admin = member(identity_app, outbox, boss, "admin")

    response = admin.client.patch(f"/api/v1/members/{membership_id(admin, boss.email)}", json=body)

    assert response.status_code == 409
    assert response.json()["code"] == "owner_protected"


def test_nobody_changes_their_own_access(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    admin = member(identity_app, outbox, boss, "admin")

    response = admin.client.patch(
        f"/api/v1/members/{membership_id(admin, admin.email)}", json={"disabled": True}
    )

    assert response.status_code == 409
    assert response.json()["code"] == "self_change"


def test_passing_the_ownership(identity_app: FastAPI, outbox: Outbox, owner_engine: Engine) -> None:
    boss = owner(identity_app, outbox)
    admin = member(identity_app, outbox, boss, "admin")

    response = boss.client.post(
        "/api/v1/organization/transfer-ownership",
        json={"membership_id": membership_id(boss, admin.email)},
    )

    assert response.status_code == 204
    assert boss.refresh()["organization"]["role"] == "admin"
    assert admin.refresh()["organization"]["role"] == "owner"
    assert "ownership.transferred" in actions(owner_engine, boss.me["organization"]["id"])


def test_only_the_owner_passes_the_ownership(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    admin = member(identity_app, outbox, boss, "admin")

    response = admin.client.post(
        "/api/v1/organization/transfer-ownership",
        json={"membership_id": membership_id(admin, admin.email)},
    )

    assert response.status_code == 403


# troca de empresa


def test_switching_company_renews_the_session(identity_app: FastAPI, outbox: Outbox) -> None:
    boss = owner(identity_app, outbox)
    other = owner(identity_app, outbox, "Outra Empresa")
    invite(boss, other.email, "field")
    other.client.post("/api/v1/invitations/accept", json={"token": outbox.last(other.email).token})
    before = other.client.cookies["session"]
    own = next(item for item in other.refresh()["organizations"] if item["name"] == "Outra Empresa")

    response = other.client.post(
        "/api/v1/me/active-organization", json={"organization_id": own["id"]}
    )

    assert response.status_code == 200
    assert response.json()["organization"] == own
    assert other.client.cookies["session"] != before
    assert other.client.get("/api/v1/organization").json()["name"] == "Outra Empresa"


def test_switching_to_someone_elses_company_is_not_found(
    identity_app: FastAPI, outbox: Outbox
) -> None:
    boss = owner(identity_app, outbox)
    stranger = owner(identity_app, outbox, "Outra Empresa")

    response = stranger.client.post(
        "/api/v1/me/active-organization",
        json={"organization_id": boss.me["organization"]["id"]},
    )

    assert response.status_code == 404


# matriz de papéis (REQUIREMENTS §3) e isolamento (RNF-01)

ADMIN_ROUTES = [
    ("GET", "/api/v1/organization", None),
    ("PATCH", "/api/v1/organization", {"name": "Nome novo"}),
    ("GET", "/api/v1/members", None),
    ("PATCH", "/api/v1/members/00000000-0000-4000-8000-000000000000", {"role": "field"}),
    ("GET", "/api/v1/invitations", None),
    ("POST", "/api/v1/invitations", {"email": "x@exemplo.com", "role": "field"}),
    ("POST", "/api/v1/invitations/00000000-0000-4000-8000-000000000000/revoke", None),
]
OWNER_ROUTES = [
    (
        "POST",
        "/api/v1/organization/transfer-ownership",
        {"membership_id": "00000000-0000-4000-8000-000000000000"},
    ),
]


@pytest.mark.parametrize(("method", "path", "body"), ADMIN_ROUTES + OWNER_ROUTES)
def test_managers_and_field_are_refused(
    identity_app: FastAPI, outbox: Outbox, method: str, path: str, body: object
) -> None:
    boss = owner(identity_app, outbox)

    for role in ("manager", "field"):
        person = member(identity_app, outbox, boss, role)
        response = person.client.request(method, path, json=body)
        assert response.status_code == 403, f"{role}: {response.text}"


@pytest.mark.parametrize(("method", "path", "body"), ADMIN_ROUTES + OWNER_ROUTES)
def test_visitors_are_refused(identity_app: FastAPI, method: str, path: str, body: object) -> None:
    assert browser(identity_app).request(method, path, json=body).status_code == 401


def test_one_company_never_reaches_another(identity_app: FastAPI, outbox: Outbox) -> None:
    first = owner(identity_app, outbox, "Primeira")
    worker = member(identity_app, outbox, first, "field")
    pending = invite(first, new_email()).json()
    second = owner(identity_app, outbox, "Segunda")
    target = membership_id(first, worker.email)

    changed = second.client.patch(f"/api/v1/members/{target}", json={"disabled": True})
    revoked = second.client.post(f"/api/v1/invitations/{pending['id']}/revoke")
    passed = second.client.post(
        "/api/v1/organization/transfer-ownership", json={"membership_id": target}
    )

    assert [changed.status_code, revoked.status_code, passed.status_code] == [404, 404, 404]
    assert [item["email"] for item in second.client.get("/api/v1/members").json()["items"]] == [
        second.email
    ]
    assert second.client.get("/api/v1/invitations").json()["items"] == []
    assert worker.refresh()["organization"]["name"] == "Primeira"
    assert len(first.client.get("/api/v1/invitations").json()["items"]) == 1
