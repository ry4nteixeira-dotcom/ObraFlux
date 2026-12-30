"""Fronteiras entre os módulos (docs/ARCHITECTURE.md, seção 5)."""

import ast
from collections.abc import Iterator
from pathlib import Path

import pytest

MODULES_DIR = Path(__file__).resolve().parents[2] / "app" / "modules"


# quem cada módulo pode chamar, já com o que vem por tabela:
# identity ← clients ← projects ← finance ← workforce, e budgets sobre os três do meio
CALLS = {
    "identity": set(),
    "clients": {"identity"},
    "projects": {"identity", "clients"},
    "finance": {"identity", "clients", "projects"},
    "workforce": {"identity", "clients", "projects", "finance"},
    "budgets": {"identity", "clients", "projects", "finance"},
    "reports": set(),  # só lê: importa models; dos serviços, só chama audit (SEC-17)
    "audit": set(),
}
EVERYONE_MAY_CALL = {"audit", "reports"}
PUBLIC_PARTS = {"service", "schemas"}


def _imported_names(tree: ast.AST, package: list[str]) -> Iterator[tuple[int, list[str]]]:
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                yield node.lineno, alias.name.split(".")
        elif isinstance(node, ast.ImportFrom):
            base = package[: len(package) - node.level + 1] if node.level else []
            base += node.module.split(".") if node.module else []
            for alias in node.names:
                yield node.lineno, [*base, alias.name]


def _problem(source: str, target: str, part: str | None) -> str | None:
    if source == "reports" and target != "audit":
        return None if part == "models" else "reports só lê models"
    if part not in PUBLIC_PARTS:
        return f"só se importa service ou schemas de {target}"
    allowed = CALLS[source] | (EVERYONE_MAY_CALL if source != "audit" else set())
    if target not in allowed:
        return f"{source} não pode depender de {target}"
    return None


def violations(modules_dir: Path) -> list[str]:
    found = set()
    for path in modules_dir.rglob("*.py"):
        relative = path.relative_to(modules_dir)
        if len(relative.parts) < 2:
            continue
        source = relative.parts[0]
        package = ["app", "modules", *relative.parts[:-1]]
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for line, name in _imported_names(tree, package):
            if name[:2] != ["app", "modules"] or len(name) < 3 or name[2] == source:
                continue
            reason = _problem(source, name[2], name[3] if len(name) > 3 else None)
            if reason:
                found.add(f"{relative.as_posix()}:{line} {reason}")
    return sorted(found)


def test_the_project_respects_the_boundaries() -> None:
    assert {path.name for path in MODULES_DIR.iterdir() if (path / "__init__.py").exists()} == {
        "identity",
        "clients",
        "budgets",
        "projects",
        "finance",
        "workforce",
        "reports",
        "audit",
    }
    assert violations(MODULES_DIR) == []


def write(root: Path, module: str, filename: str, code: str) -> None:
    folder = root / module
    folder.mkdir(exist_ok=True)
    (folder / "__init__.py").touch()
    (folder / filename).write_text(code, encoding="utf-8")


@pytest.mark.parametrize(
    ("module", "code"),
    [
        # models de outro módulo, em todas as formas de importar
        ("projects", "from app.modules.clients.models import Client"),
        ("projects", "from app.modules.clients import models"),
        ("projects", "import app.modules.clients.models"),
        ("projects", "from ..clients import models"),
        ("projects", "from ..clients.models import Client"),
        ("projects", "from app.modules import clients"),
        ("projects", "from app.modules.clients.router import router"),
        # dependência na direção errada
        ("clients", "from app.modules.projects.service import start"),
        ("finance", "from app.modules.budgets.service import approve"),
        ("projects", "from app.modules.budgets import service"),
        ("finance", "from app.modules.workforce import service"),
        ("audit", "from app.modules.identity import service"),
        # reports só lê
        ("reports", "from app.modules.finance.service import pay"),
    ],
)
def test_forbidden_import_is_caught(tmp_path: Path, module: str, code: str) -> None:
    write(tmp_path, module, "service.py", code + "\n")

    found = violations(tmp_path)

    assert len(found) == 1
    assert found[0].startswith(f"{module}/service.py:1 ")


@pytest.mark.parametrize(
    ("module", "code"),
    [
        ("clients", "from app.modules.identity.service import current"),
        ("workforce", "from app.modules.projects import service"),
        ("budgets", "from app.modules.finance.service import create_installments"),
        ("budgets", "from ..projects.schemas import ProjectOut"),
        ("finance", "from app.modules.audit import service"),
        ("projects", "from app.modules.reports.service import open_work_logs"),
        ("reports", "from app.modules.finance.models import Entry"),
        ("clients", "from .models import Client\nfrom app.core.schemas import InputModel"),
        ("clients", "from app.modules.clients.models import Client"),
    ],
)
def test_allowed_import_passes(tmp_path: Path, module: str, code: str) -> None:
    write(tmp_path, module, "service.py", code + "\n")

    assert violations(tmp_path) == []
