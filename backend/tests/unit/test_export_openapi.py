import json
import os
import subprocess
import sys
from pathlib import Path

from scripts.export_openapi import openapi_document

BACKEND = Path(__file__).resolve().parents[2]


def test_the_document_lists_health_and_leaves_the_measurement_route_out() -> None:
    paths = openapi_document()["paths"]

    assert "/api/v1/health" in paths
    assert "/api/v1/diag" not in paths  # só existe quando ligada


def test_exporting_needs_no_database_and_no_settings() -> None:
    configured = {"DATABASE_URL", "MIGRATION_DATABASE_URL", "APP_ENV", "APP_ORIGIN", "DIAG_ENABLED"}
    result = subprocess.run(
        [sys.executable, "-m", "scripts.export_openapi", "--stdout"],
        cwd=BACKEND,
        env={name: value for name, value in os.environ.items() if name not in configured},
        capture_output=True,
        text=True,
    )

    assert result.returncode == 0, result.stderr
    assert "/api/v1/health" in json.loads(result.stdout)["paths"]
