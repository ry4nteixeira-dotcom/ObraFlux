"""Publicar: chamar o Render e esperar o novo commit responder. O servidor aqui é de mentira."""

import gc
import json
import os
import subprocess
import sys
import threading
from collections.abc import Iterator
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from scripts.deploy import DeployError, deploy

BACKEND = Path(__file__).resolve().parents[2]
COMMIT = "0123456789abcdef0123456789abcdef01234567"


@dataclass
class Render:
    url: str = ""
    hook_status: int = 201
    # o que /health responde, em ordem; o último se repete
    answers: list[tuple[int, str]] = field(default_factory=list)
    posts: list[str] = field(default_factory=list)
    # quantas respostas de /health chegam cortadas antes das de cima
    cut_answers: int = 0
    # o gancho responde algo que não é HTTP
    hook_garbled: bool = False


def health(version: str) -> tuple[int, str]:
    return 200, json.dumps({"status": "ok", "version": version})


@pytest.fixture
def render() -> Iterator[Render]:
    state = Render(answers=[health(COMMIT)])

    class Handler(BaseHTTPRequestHandler):
        def reply(self, status: int, body: str) -> None:
            self.send_response(status)
            self.end_headers()
            self.wfile.write(body.encode())

        def do_POST(self) -> None:
            state.posts.append(self.path)
            if state.hook_garbled:
                self.wfile.write(b"isto nao e HTTP\r\n\r\n")
                return
            self.reply(state.hook_status, "{}")

        def do_GET(self) -> None:
            assert self.path == "/api/v1/health"
            if state.cut_answers:
                state.cut_answers -= 1
                self.send_response(200)
                self.send_header("Content-Length", "100")
                self.end_headers()
                self.wfile.write(b"{")
                return
            self.reply(*(state.answers.pop(0) if len(state.answers) > 1 else state.answers[0]))

        def log_message(self, *args: object) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever)
    thread.start()
    state.url = f"http://127.0.0.1:{server.server_port}"
    yield state
    server.shutdown()
    thread.join()
    server.server_close()
    gc.collect()  # uma conexão deixada aberta reprova este teste, e não um outro mais tarde


def publish(render: Render, timeout: float = 5.0) -> None:
    hook = f"{render.url}/deploy/srv-1?key=chave-secreta"
    deploy(hook, render.url, COMMIT, timeout=timeout, interval=0.01)


def test_asks_for_exactly_this_commit_and_keeps_the_hook_key(render: Render) -> None:
    publish(render)

    assert render.posts == [f"/deploy/srv-1?key=chave-secreta&ref={COMMIT}"]


def test_waits_while_the_old_version_or_an_error_answers(render: Render) -> None:
    render.answers = [health("antigo"), (502, "<html>"), (200, "<html>"), health(COMMIT)]

    publish(render)

    assert render.answers == [health(COMMIT)]


def test_keeps_waiting_when_an_answer_arrives_cut_short(render: Render) -> None:
    render.cut_answers = 2

    publish(render)

    assert render.cut_answers == 0


def test_a_hook_that_does_not_speak_http_fails_cleanly(render: Render) -> None:
    render.hook_garbled = True

    with pytest.raises(DeployError, match="Não consegui chamar o Render"):
        publish(render)


def test_a_mistyped_hook_fails_without_showing_the_key() -> None:
    with pytest.raises(DeployError) as failure:
        deploy("api.render.com/deploy/srv-1?key=chave-secreta", "http://127.0.0.1:1", COMMIT)

    assert "chave-secreta" not in str(failure.value)


@pytest.mark.parametrize(
    "address",
    ["obraflux.onrender.com", "https://", "https://x.com:porta", "https://x.com/um caminho"],
)
def test_a_mistyped_app_address_fails_before_asking_for_the_publish(
    render: Render, address: str
) -> None:
    with pytest.raises(DeployError, match="APP_URL"):
        deploy(f"{render.url}/deploy/srv-1?key=chave-secreta", address, COMMIT, timeout=0.2)

    assert render.posts == []


def test_spaces_around_the_app_address_are_ignored(render: Render) -> None:
    deploy(f"{render.url}/deploy/srv-1", f" {render.url}/\n", COMMIT, timeout=5, interval=0.01)

    assert len(render.posts) == 1


def test_fails_when_the_new_version_never_answers(render: Render) -> None:
    render.answers = [health("antigo")]

    with pytest.raises(DeployError, match="não respondeu"):
        publish(render, timeout=0.2)


def test_a_refused_hook_fails_without_showing_the_address(render: Render) -> None:
    render.hook_status = 404

    with pytest.raises(DeployError) as failure:
        publish(render)

    assert "404" in str(failure.value)
    assert "chave-secreta" not in str(failure.value)
    assert "127.0.0.1" not in str(failure.value)


def test_the_command_reads_the_environment(render: Render) -> None:
    variables = {
        "RENDER_DEPLOY_HOOK": f"{render.url}/deploy/srv-1?key=chave-secreta",
        "APP_URL": f"{render.url}/",
        "GITHUB_SHA": COMMIT,
    }

    done = subprocess.run(
        [sys.executable, "-m", "scripts.deploy"],
        cwd=BACKEND,
        env=os.environ | variables,
        capture_output=True,
        text=True,
    )

    assert done.returncode == 0, done.stderr
    assert "chave-secreta" not in done.stdout + done.stderr


@pytest.mark.parametrize("missing", ["RENDER_DEPLOY_HOOK", "APP_URL", "GITHUB_SHA"])
def test_the_command_names_the_missing_variable(missing: str) -> None:
    variables = {"RENDER_DEPLOY_HOOK": "https://x", "APP_URL": "https://y", "GITHUB_SHA": COMMIT}

    done = subprocess.run(
        [sys.executable, "-m", "scripts.deploy"],
        cwd=BACKEND,
        env=os.environ | variables | {missing: ""},
        capture_output=True,
        text=True,
    )

    assert done.returncode == 1
    assert missing in done.stderr
