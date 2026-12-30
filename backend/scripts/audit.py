"""Portão de auditoria de dependências (SEC-15).

Uso, na pasta backend:
    uv run python -m scripts.audit

Audita o que está travado em uv.lock e em frontend/package-lock.json, sem instalar.
Reprova falha Python que já tem versão corrigida (o pip-audit não informa a gravidade,
então qualquer uma conta) e falha npm alta ou crítica que já tem correção. Se a
auditoria não conseguir rodar, também reprova.
"""

import json
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

BACKEND = Path(__file__).resolve().parents[1]
FRONTEND = BACKEND.parent / "frontend"
SERIOUS = {"high", "critical"}

# Exceções: id do aviso (GHSA, PYSEC ou CVE) -> motivo escrito, com até quando vale
EXCEPTIONS: dict[str, str] = {}


class AuditError(Exception):
    """A auditoria não pôde ser feita ou uma exceção está mal escrita."""


@dataclass(frozen=True)
class Finding:
    package: str
    ids: tuple[str, ...]
    detail: str


def _json_from(command: list[str], cwd: Path) -> dict[str, Any]:
    done = subprocess.run(command, cwd=cwd, capture_output=True, text=True, encoding="utf-8")
    try:
        report = json.loads(done.stdout)
    except ValueError:
        report = None
    if not isinstance(report, dict) or "error" in report:
        said = (done.stderr or done.stdout).strip()[-800:]
        raise AuditError(f"A auditoria não rodou em {cwd}: {said}")
    return report


def audit_python(pins: Path) -> list[Finding]:
    """`pins` é uma lista de versões exatas (nome==versão). Nada é instalado."""
    command = [sys.executable, "-m", "pip_audit", "--requirement", str(pins)]
    command += ["--no-deps", "--disable-pip", "--format", "json", "--progress-spinner", "off"]
    report = _json_from(command, BACKEND)
    return [
        Finding(
            package=dependency["name"],
            ids=(flaw["id"], *flaw.get("aliases", [])),
            detail=f"{dependency['version']} -> {', '.join(flaw['fix_versions'])}",
        )
        for dependency in report["dependencies"]
        for flaw in dependency.get("vulns", [])
        if flaw["fix_versions"]
    ]


def audit_npm(web: Path) -> list[Finding]:
    """`web` é a pasta com package.json e package-lock.json. Nada é instalado."""
    npm = shutil.which("npm")
    if not npm:
        raise AuditError("npm não encontrado. Instale o Node.js.")
    report = _json_from([npm, "audit", "--json", "--package-lock-only"], web)
    return [
        Finding(
            package=name,
            ids=(advisory["url"].rsplit("/", 1)[-1],),
            detail=f"{advisory['severity']}: {advisory['title']}",
        )
        for name, entry in report["vulnerabilities"].items()
        if entry["fixAvailable"]
        # texto em vez de objeto é falha herdada, já listada no pacote de origem
        for advisory in entry["via"]
        if isinstance(advisory, dict) and advisory["severity"] in SERIOUS
    ]


def locked_python(directory: Path) -> Path:
    """As versões travadas em uv.lock, no formato que o pip-audit lê."""
    uv = shutil.which("uv")
    if not uv:
        raise AuditError("uv não encontrado.")
    pins = directory / "pins.txt"
    command = [uv, "export", "--frozen", "--all-groups", "--no-hashes", "--no-emit-project"]
    subprocess.run(
        [*command, "--output-file", str(pins)], cwd=BACKEND, check=True, capture_output=True
    )
    return pins


def run(
    python_pins: Path | None, web: Path | None, exceptions: Mapping[str, str] = EXCEPTIONS
) -> int:
    unexplained = [key for key, reason in exceptions.items() if not reason.strip()]
    if unexplained:
        raise AuditError(f"Exceção sem motivo escrito: {', '.join(unexplained)}")

    findings = audit_python(python_pins) if python_pins else []
    findings += audit_npm(web) if web else []

    failed = False
    for finding in findings:
        reason = next((exceptions[key] for key in finding.ids if key in exceptions), None)
        status = f"aceita ({reason})" if reason else "REPROVA"
        print(f"{status}: {finding.package} {finding.detail} [{', '.join(finding.ids)}]")
        failed = failed or not reason
    if not failed:
        print("Auditoria de dependências: nada a corrigir.")
    return 1 if failed else 0


def main() -> None:
    try:
        with tempfile.TemporaryDirectory() as directory:
            sys.exit(run(locked_python(Path(directory)), FRONTEND))
    except AuditError as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
