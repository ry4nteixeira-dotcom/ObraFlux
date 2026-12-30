"""Gera o cliente da API da interface a partir do OpenAPI (D-09).

Uso, na pasta backend, depois de `npm ci` em frontend:
    uv run python -m scripts.export_openapi            grava frontend/src/lib/api/schema.d.ts
    uv run python -m scripts.export_openapi --stdout   só imprime o documento OpenAPI

Não precisa de banco nem de variáveis de ambiente.
"""

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from app.core.config import load_settings
from app.main import create_app

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
GENERATOR = FRONTEND / "node_modules" / "openapi-typescript" / "bin" / "cli.js"
TARGET = FRONTEND / "src" / "lib" / "api" / "schema.d.ts"


def openapi_document() -> dict[str, Any]:
    # valores fictícios: nada se conecta. A rota de medição fica desligada, como publicada
    settings = load_settings(
        {
            "APP_ENV": "test",
            "DATABASE_URL": "postgresql://unused@localhost/unused",
            "APP_ORIGIN": "http://localhost:5173",
            "THROTTLE_KEY": "ficticia-so-para-gerar-o-cliente-da-api",
            "PUBLIC_LINK_KEY": "ficticia-so-para-gerar-o-cliente-da-api",
        }
    )
    return create_app(settings).openapi()


def main() -> None:
    document = json.dumps(openapi_document(), indent=2, ensure_ascii=False) + "\n"
    if "--stdout" in sys.argv[1:]:
        sys.stdout.write(document)
        return
    node = shutil.which("node")
    if not node or not GENERATOR.is_file():
        sys.exit("Instale o Node.js e rode `npm ci` na pasta frontend antes.")
    with tempfile.TemporaryDirectory() as directory:
        source = Path(directory) / "openapi.json"
        source.write_text(document, encoding="utf-8")
        TARGET.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([node, str(GENERATOR), str(source), "-o", str(TARGET)], check=True)


if __name__ == "__main__":
    main()
