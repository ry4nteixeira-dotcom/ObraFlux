"""O portão de auditoria reprova dependência com falha publicada (SEC-15).

Consulta os serviços de avisos do PyPI e do npm: precisa de internet. Nada é instalado.
"""

import shutil
from pathlib import Path

import pytest

from scripts.audit import AuditError, audit_npm, audit_python, run

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "audit"


@pytest.fixture
def vulnerable_web(tmp_path: Path) -> Path:
    # guardados com outro nome para o GitHub não os tratar como dependências do repositório
    shutil.copy(FIXTURES / "vulnerable-package.json", tmp_path / "package.json")
    shutil.copy(FIXTURES / "vulnerable-lock.json", tmp_path / "package-lock.json")
    return tmp_path


@pytest.fixture
def clean_web(tmp_path: Path) -> Path:
    (tmp_path / "package.json").write_text(
        '{"name": "clean", "version": "1.0.0"}', encoding="utf-8"
    )
    (tmp_path / "package-lock.json").write_text(
        '{"name": "clean", "version": "1.0.0", "lockfileVersion": 3, "requires": true,'
        ' "packages": {"": {"name": "clean", "version": "1.0.0"}}}',
        encoding="utf-8",
    )
    return tmp_path


@pytest.fixture
def clean_pins(tmp_path: Path) -> Path:
    pins = tmp_path / "pins.txt"
    pins.write_text("six==1.17.0\n", encoding="utf-8")
    return pins


def test_a_python_version_with_a_published_flaw_is_found() -> None:
    findings = audit_python(FIXTURES / "vulnerable-pins.txt")

    assert {finding.package for finding in findings} == {"pyyaml"}


def test_an_npm_version_with_a_high_flaw_is_found_without_installing(vulnerable_web: Path) -> None:
    findings = audit_npm(vulnerable_web)

    assert {finding.package for finding in findings} == {"lodash"}
    assert not (vulnerable_web / "node_modules").exists()


def test_the_gate_fails_on_either_ecosystem(
    vulnerable_web: Path, clean_pins: Path, tmp_path_factory: pytest.TempPathFactory
) -> None:
    assert run(python_pins=FIXTURES / "vulnerable-pins.txt", web=None) == 1
    assert run(python_pins=None, web=vulnerable_web) == 1


def test_the_gate_passes_when_there_is_nothing(clean_web: Path, clean_pins: Path) -> None:
    assert run(python_pins=clean_pins, web=clean_web) == 0


def test_an_exception_with_a_written_reason_lets_a_finding_through() -> None:
    pins = FIXTURES / "vulnerable-pins.txt"
    accepted = {finding.ids[0]: "exemplo de teste" for finding in audit_python(pins)}

    assert run(python_pins=pins, web=None, exceptions=accepted) == 0


def test_an_exception_without_a_reason_is_refused() -> None:
    with pytest.raises(AuditError, match="motivo"):
        run(python_pins=None, web=None, exceptions={"GHSA-xxxx": "  "})


def test_an_audit_that_cannot_run_is_not_a_pass(tmp_path: Path) -> None:
    with pytest.raises(AuditError):
        audit_npm(tmp_path)  # pasta sem lockfile
