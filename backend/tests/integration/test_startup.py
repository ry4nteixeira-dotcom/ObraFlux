"""A API sobe com o papel restrito e se recusa a subir com o papel dono."""

import json
import logging

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.engine import URL

from app.core.db import UnsafeDatabaseRole
from app.core.logging import JsonFormatter
from tests.integration.conftest import MakeApp


def test_starts_with_the_application_role_and_logs_the_timings(
    make_app: MakeApp, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.INFO, logger="obraflux"), TestClient(make_app()) as client:
        assert client.get("/api/v1/health").status_code == 200

    lines = [json.loads(JsonFormatter().format(record)) for record in caplog.records]
    startup = next(line for line in lines if line["event"] == "startup")
    assert startup["password_hash_ms"] > 0
    assert startup["database_query_ms"] > 0


def test_refuses_to_start_with_the_owner_role(make_app: MakeApp, owner_url: URL) -> None:
    owner = owner_url.set(drivername="postgresql").render_as_string(hide_password=False)

    with pytest.raises(UnsafeDatabaseRole), TestClient(make_app(DATABASE_URL=owner)):
        pass
