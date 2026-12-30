"""Pede ao Render este commit e espera ele responder em /api/v1/health.

Uso, na pasta backend (quem chama é o .github/workflows/deploy.yml):
    uv run python -m scripts.deploy

Lê RENDER_DEPLOY_HOOK (segredo), APP_URL e GITHUB_SHA. O endereço do gancho tem uma
chave e nunca é impresso.
"""

import http.client
import json
import os
import sys
import time
import urllib.error
import urllib.request
from urllib.parse import urlencode, urlsplit

REQUEST_TIMEOUT = 90  # acima do tempo para o serviço gratuito acordar


class DeployError(Exception):
    """A publicação não aconteceu."""


def _ask_for(hook: str, commit: str) -> None:
    separator = "&" if "?" in hook else "?"
    try:
        # aqui dentro: um endereço mal digitado já falha no Request, com a chave na mensagem
        request = urllib.request.Request(
            f"{hook}{separator}{urlencode({'ref': commit})}", method="POST"
        )
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT):
            pass
    except urllib.error.HTTPError as error:
        error.close()
        raise DeployError(f"O Render recusou o pedido de publicação: {error.code}.") from None
    except (OSError, ValueError, http.client.HTTPException) as error:
        raise DeployError(f"Não consegui chamar o Render ({type(error).__name__}).") from None


def _checked(app_url: str) -> str:
    """O endereço sem sobras. Digitado errado, falha já, e não depois de esperar 15 minutos."""
    address = app_url.strip().rstrip("/")
    try:
        parts = urlsplit(address)
        parts.port  # noqa: B018  (porta que não é número só falha aqui)
        valid = parts.scheme in ("http", "https") and bool(parts.hostname)
    except ValueError:
        valid = False
    if not valid or any(char.isspace() for char in address):
        raise DeployError("APP_URL inválido. Use o endereço completo, com https://.")
    return address


def _version_now(app_url: str) -> str | None:
    """A versão no ar, ou None enquanto a resposta não for a saúde da API."""
    try:
        with urllib.request.urlopen(
            f"{app_url}/api/v1/health", timeout=REQUEST_TIMEOUT
        ) as response:
            body = json.load(response)
    except urllib.error.HTTPError as error:
        error.close()  # a resposta de erro segura a conexão até ser fechada
        return None
    except (OSError, ValueError, http.client.HTTPException):
        return None  # a troca de versão pode cortar a resposta pelo meio
    return str(body.get("version")) if isinstance(body, dict) else None


def deploy(
    hook: str, app_url: str, commit: str, timeout: float = 900, interval: float = 10
) -> None:
    app_url = _checked(app_url)
    _ask_for(hook, commit)
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if _version_now(app_url) == commit:
            return
        time.sleep(interval)
    raise DeployError(
        f"O commit {commit[:7]} não respondeu em {timeout:.0f} s. Veja o log do deploy no Render."
    )


def main() -> None:
    values = {name: os.environ.get(name, "") for name in ("RENDER_DEPLOY_HOOK", "APP_URL")}
    values["GITHUB_SHA"] = os.environ.get("GITHUB_SHA", "")
    missing = [name for name, value in values.items() if not value]
    if missing:
        sys.exit(f"Variável ausente: {', '.join(missing)}.")
    try:
        deploy(values["RENDER_DEPLOY_HOOK"], values["APP_URL"], values["GITHUB_SHA"])
    except DeployError as error:
        sys.exit(str(error))
    print(f"No ar: {values['GITHUB_SHA'][:7]}")


if __name__ == "__main__":
    main()
