"""Serve a interface compilada pela própria API, na mesma origem (D-02, RNF-15)."""

import mimetypes
import os
from pathlib import Path

from fastapi import FastAPI
from starlette.staticfiles import StaticFiles
from starlette.types import Receive, Scope, Send

# o registro do Windows pode trocar estes tipos, e com nosniff o navegador recusa o script
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")

# o Vite põe o hash do conteúdo no nome do que fica em assets/
FOREVER = "public, max-age=31536000, immutable"

# nunca viram a página da interface: a API e a documentação dela, que em produção não existe
RESERVED = ("api", "docs", "redoc")


def serve_interface(app: FastAPI, directory: Path) -> None:
    """Responde o que nenhuma rota respondeu. Fora de /api, é arquivo ou tela da interface."""
    files = StaticFiles(directory=directory)
    not_found = app.router.default

    async def interface(scope: Scope, receive: Receive, send: Send) -> None:
        path: str = scope.get("path", "").lstrip("/")
        reserved = path.split("/", 1)[0] in RESERVED
        if scope["type"] != "http" or scope["method"] not in ("GET", "HEAD") or reserved:
            await not_found(scope, receive, send)
            return
        wanted = Path(os.path.normpath(path or "index.html"))
        hashed = wanted.parts[:1] == ("assets",)
        if not wanted.suffix and not hashed:
            wanted = Path("index.html")  # endereço de tela: quem decide o que mostrar é o React
        response = await files.get_response(str(wanted), scope)  # arquivo ausente: 404
        response.headers["Cache-Control"] = FOREVER if hashed else "no-cache"
        await response(scope, receive, send)

    app.router.default = interface
