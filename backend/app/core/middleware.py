"""Camadas em volta da aplicação: log, cabeçalhos, compressão, erro e limites."""

import asyncio
import time
import uuid

from fastapi import FastAPI
from starlette.datastructures import Headers, MutableHeaders
from starlette.middleware.gzip import GZipMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.errors import problem
from app.core.logging import log, log_error

MAX_BODY = 1024 * 1024  # 1 MB (SEC-21); o envio de fotos, na versão 2, terá o próprio limite

CONTENT_SECURITY_POLICY = (
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
    "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; "
    "form-action 'self'; frame-ancestors 'none'"
)
PERMISSIONS_POLICY = "camera=(), geolocation=(), microphone=(), payment=()"
DOCS_PATHS = ("/docs", "/docs/oauth2-redirect")
PROPOSAL_PATH = "/proposta"  # a página do cliente, aberta por link (SEC-10)


class RequestLogMiddleware:
    """Dá um request_id a cada pedido e registra o modelo da rota, nunca o caminho."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = uuid.uuid4().hex
        scope.setdefault("state", {})["request_id"] = request_id
        started = time.perf_counter()
        status = 500

        async def send_and_note(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_and_note)
        finally:
            route = scope.get("route")
            log(
                "request",
                request_id=request_id,
                method=scope["method"],
                route=getattr(route, "path", "unmatched"),
                status=status,
                duration_ms=round((time.perf_counter() - started) * 1000, 1),
            )


class SecurityHeadersMiddleware:
    """SEC-13 e SEC-25. Nenhum cabeçalho CORS é enviado."""

    def __init__(self, app: ASGIApp, production: bool) -> None:
        self.app = app
        self.production = production

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path: str = scope["path"]

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                # a página do Swagger, só fora de produção, usa script externo
                if self.production or path not in DOCS_PATHS:
                    headers["Content-Security-Policy"] = CONTENT_SECURITY_POLICY
                headers["Strict-Transport-Security"] = "max-age=31536000"
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
                headers["Permissions-Policy"] = PERMISSIONS_POLICY
                headers["Cross-Origin-Opener-Policy"] = "same-origin"
                if path.startswith("/api/"):
                    headers["Cache-Control"] = "no-store"
                if path == PROPOSAL_PATH:
                    headers["X-Robots-Tag"] = "noindex, nofollow"
                    headers["Referrer-Policy"] = "no-referrer"
            await send(message)

        await self.app(scope, receive, send_with_headers)


class CatchErrorsMiddleware:
    """Qualquer outro erro vira 500 só com o request_id (SEC-25)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def send_and_note(message: Message) -> None:
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, receive, send_and_note)
        except Exception as error:
            log_error(scope["state"]["request_id"], error)
            if started:
                raise RuntimeError("resposta interrompida") from None
            await problem(scope, 500, "internal_error")(scope, receive, send)
            state = scope["app"].state
            if state.alert.due():  # depois da resposta: o envio não segura quem pediu
                name = type(error).__name__
                await asyncio.to_thread(
                    state.alert.send, state.mailer, scope["state"]["request_id"], name
                )


class InputLimitsMiddleware:
    """Corpo de até 1 MB, com ou sem Content-Length, e endereço sem caractere nulo."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        query: bytes = scope.get("query_string", b"")
        if "\x00" in scope["path"] or b"%00" in query or b"\x00" in query:
            errors = [{"field": "url", "code": "null_character"}]
            await problem(scope, 422, "validation_error", errors)(scope, receive, send)
            return

        declared = Headers(scope=scope).get("content-length", "")
        if declared.isdigit() and int(declared) > MAX_BODY:
            await problem(scope, 413, "payload_too_large")(scope, receive, send)
            return

        # lê até o limite antes de entregar: um envio sem Content-Length não escapa
        body = bytearray()
        more = True
        while more:
            message = await receive()
            if message["type"] != "http.request":
                return  # o cliente desistiu
            body.extend(message.get("body", b""))
            more = message.get("more_body", False)
            if len(body) > MAX_BODY:
                await problem(scope, 413, "payload_too_large")(scope, receive, send)
                return

        delivered = False

        async def replay() -> Message:
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, replay, send)


CHANGING = {"POST", "PUT", "PATCH", "DELETE"}


class OriginMiddleware:
    """SEC-07: alterar dados exige a própria origem e, havendo corpo, JSON."""

    def __init__(self, app: ASGIApp, origin: str) -> None:
        self.app = app
        self.origin = origin

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["method"] not in CHANGING
            or not scope["path"].startswith("/api/")
        ):
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        if headers.get("origin") != self.origin:
            await problem(scope, 403, "bad_origin")(scope, receive, send)
            return
        has_body = headers.get("content-length", "0") != "0" or "transfer-encoding" in headers
        content_type = headers.get("content-type", "").split(";")[0].strip().lower()
        if has_body and content_type != "application/json":
            errors = [{"field": "body", "code": "json_required"}]
            await problem(scope, 422, "validation_error", errors)(scope, receive, send)
            return
        await self.app(scope, receive, send)


def add_middlewares(app: FastAPI, production: bool, origin: str) -> None:
    # o último acrescentado é o mais externo
    app.add_middleware(InputLimitsMiddleware)
    app.add_middleware(OriginMiddleware, origin=origin)
    app.add_middleware(CatchErrorsMiddleware)
    app.add_middleware(GZipMiddleware, minimum_size=500)
    app.add_middleware(SecurityHeadersMiddleware, production=production)
    app.add_middleware(RequestLogMiddleware)
