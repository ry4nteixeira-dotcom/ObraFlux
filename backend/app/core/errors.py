"""Erros em application/problem+json (docs/API.md e contracts/http-api.md)."""

from typing import Any

import psycopg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from sqlalchemy.exc import DBAPIError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse
from starlette.types import Scope

TITLES = {
    "validation_error": "Dados inválidos",
    "not_found": "Não encontrado",
    "method_not_allowed": "Método não permitido",
    "request_error": "Pedido recusado",
    "busy": "Registro ocupado",
    "payload_too_large": "Pedido grande demais",
    "unavailable": "Serviço indisponível",
    "internal_error": "Erro inesperado",
    "bad_origin": "Origem não permitida",
    "unauthenticated": "Entre para continuar",
    "forbidden": "Sem permissão",
    "invalid_credentials": "E-mail ou senha não conferem",
    "email_in_use": "E-mail já cadastrado",
    "invalid_token": "Link inválido ou vencido",
    "too_many_attempts": "Muitas tentativas",
    "already_exists": "Este registro já existe",
    "email_not_verified": "Confirme seu e-mail",
    "already_member": "Esta pessoa já faz parte da empresa",
    "invitation_pending": "Já há um convite esperando",
    "login_required": "Entre para aceitar o convite",
    "email_mismatch": "O convite é de outro e-mail",
    "owner_protected": "O proprietário não pode ser alterado",
    "self_change": "Você não pode mudar o próprio acesso",
    "email_quota": "Limite diário de e-mails",
    "amount_too_large": "Valor acima do máximo",
    "client_archived": "Cliente arquivado",
    "stale_version": "Alguém salvou antes de você",
    "budget_not_editable": "Orçamento já enviado",
    "budget_not_deletable": "Este orçamento não pode ser excluído",
    "budget_not_revisable": "Este orçamento não aceita revisão",
    "budget_incomplete": "Falta pouco para enviar",
    "budget_not_sent": "Orçamento ainda não enviado",
    "budget_not_open": "Este orçamento não espera mais resposta",
    "budget_decided": "Esta proposta já foi respondida",
    "budget_expired": "Esta proposta venceu",
    "budget_superseded": "Existe uma versão mais nova",
    "client_without_email": "Cliente sem e-mail",
    "nothing_to_notify": "Não há aviso para enviar",
    "budget_not_ready": "Orçamento ainda não permite isso",
    "project_closed": "Obra encerrada",
    "invalid_transition": "A obra não pode mudar para esta situação",
    "stage_from_budget": "Etapa do contrato",
    "stage_in_use": "Etapa em uso",
    "suppression_exceeds": "Supressão maior que a obra",
    "already_generated": "As parcelas já foram geradas",
    "entry_paid": "Lançamento já pago",
    "entry_not_paid": "Lançamento ainda não pago",
    "entry_canceled": "Lançamento cancelado",
    "entry_from_closing": "Lançamento de diárias",
    "project_paused": "Obra pausada",
    "open_work_logs": "Há diárias em aberto",
    "log_closed": "Diária já fechada",
    "log_of_other": "Diária registrada por outra pessoa",
    "closing_changed": "As diárias mudaram",
    "second_factor_required": "Falta o código",
    "invalid_second_factor": "Código não confere",
    "two_factor_already_on": "A segunda etapa já está ligada",
}
DETAILS = {
    "busy": "Outra ação está alterando este registro. Tente de novo.",
    "unavailable": "Não foi possível concluir agora. Tente de novo.",
    "forbidden": "Você não tem acesso a esta ação. Peça a um administrador.",
    "invalid_token": "Este link não vale mais. Peça um novo.",
    "too_many_attempts": "Espere um pouco e tente de novo.",
    "email_not_verified": "Confirme seu e-mail antes de convidar pessoas ou enviar orçamentos.",
    "owner_protected": "O proprietário só muda pela passagem de propriedade.",
    "email_quota": "A empresa já enviou o máximo de e-mails de hoje. Tente amanhã.",
    "amount_too_large": "Nenhum valor pode passar de R$ 999.999.999,99.",
    "client_archived": "Escolha outro cliente ou desarquive este.",
    "stale_version": "Carregue a versão nova antes de salvar.",
    "budget_not_editable": "Crie uma revisão para alterar este orçamento.",
    "budget_not_deletable": "Só se exclui rascunho da primeira revisão. Os demais são histórico.",
    "budget_not_revisable": "Só orçamento enviado ou recusado vira revisão.",
    "budget_not_sent": "Envie o orçamento para ter o link.",
    "budget_expired": "Peça uma versão nova.",
    "budget_superseded": "Peça o link novo.",
    "client_without_email": "Cadastre o e-mail do cliente ou copie o link.",
    "budget_not_ready": "Só orçamento aceito inicia obra, e só depois dela gera parcelas.",
    "project_closed": "Obra concluída ou cancelada não recebe mudanças.",
    "stage_from_budget": "Para tirar uma etapa do contrato, faça uma supressão.",
    "stage_in_use": "Esta etapa tem lançamento, diária ou supressão.",
    "suppression_exceeds": "Ela passa do contratado ou do previsto da etapa.",
    "already_generated": "Para gerar de novo, cancele todas as parcelas deste orçamento.",
    "entry_paid": "Estorne a baixa antes de mudar valor, obra ou categoria.",
    "entry_canceled": "Lançamento cancelado fica só no histórico.",
    "entry_from_closing": "Ele representa diárias. Para mudar, cancele e feche de novo.",
    "project_paused": "Obra pausada não recebe diária.",
    "open_work_logs": "Feche ou tire as diárias em aberto antes de encerrar a obra.",
    "log_closed": "Para corrigir, cancele a conta a pagar do fechamento.",
    "log_of_other": "O campo corrige só as diárias que registrou.",
    "closing_changed": "Alguma diária mudou depois da prévia. Confira de novo.",
    "second_factor_required": "Escreva o código do aplicativo autenticador.",
    "invalid_second_factor": "Use o código atual do aplicativo ou um código de recuperação.",
}
HTTP_CODES = {404: "not_found", 405: "method_not_allowed"}

# a resposta de erro não pode ser muito maior que o pedido
MAX_ERRORS = 20
MAX_FIELD = 100

# SQLSTATE do PostgreSQL
BUSY = {"55P03", "40001", "40P01"}  # trava ocupada, serialização e deadlock
UNAVAILABLE = {"57014", "25P03"}  # tempo máximo da consulta e da transação parada
UNAVAILABLE_CLASSES = {"08", "53", "57", "58"}  # conexão, recursos e operação


def problem(
    scope: Scope,
    status: int,
    code: str,
    errors: list[dict[str, str]] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body: dict[str, Any] = {
        "type": "about:blank",
        "title": TITLES[code],
        "status": status,
        "code": code,
        "request_id": scope.get("state", {}).get("request_id", ""),
    }
    if code in DETAILS:
        body["detail"] = DETAILS[code]
    if errors:
        body["errors"] = errors
    return JSONResponse(
        body, status_code=status, headers=headers, media_type="application/problem+json"
    )


class AppError(Exception):
    """Recusa prevista por uma regra: vira problem+json com um `code` estável."""

    def __init__(
        self,
        status: int,
        code: str,
        errors: list[dict[str, str]] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(code)
        self.status = status
        self.code = code
        self.errors = errors
        self.headers = headers


def field_error(field: str, code: str) -> AppError:
    return AppError(422, "validation_error", [{"field": field, "code": code}])


async def _app_error(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, AppError)
    return problem(request.scope, error.status, error.code, error.errors, error.headers)


def _field(location: tuple[Any, ...], kind: str) -> str:
    # o primeiro item é a origem (body, query, path); em JSON quebrado o resto é a posição
    parts = location[1:]
    if kind == "json_invalid" or not parts:
        return str(location[0])
    return ".".join(str(part) for part in parts)[:MAX_FIELD]


async def _validation(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, RequestValidationError)
    # só campo e motivo: nada do que foi enviado volta na resposta
    errors = [
        {"field": _field(tuple(item["loc"]), item["type"]), "code": item["type"]}
        for item in error.errors()[:MAX_ERRORS]
    ]
    return problem(request.scope, 422, "validation_error", errors)


async def _http(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, HTTPException)
    if error.status_code == 400:  # o FastAPI não conseguiu ler o corpo
        errors = [{"field": "body", "code": "body_invalid"}]
        return problem(request.scope, 422, "validation_error", errors)
    code = HTTP_CODES.get(error.status_code, "request_error")
    headers = dict(error.headers) if error.headers else None
    return problem(request.scope, error.status_code, code, headers=headers)


async def _database(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, DBAPIError)
    sqlstate: str | None = getattr(error.orig, "sqlstate", None)
    if sqlstate in BUSY:
        return problem(request.scope, 409, "busy")
    if sqlstate == "23505":  # repetição do mesmo envio, ou dois ao mesmo tempo
        return problem(request.scope, 409, "already_exists")
    lost = error.connection_invalidated or (
        sqlstate is None and isinstance(error.orig, psycopg.OperationalError)
    )
    if lost or sqlstate in UNAVAILABLE or (sqlstate or "")[:2] in UNAVAILABLE_CLASSES:
        return problem(request.scope, 503, "unavailable")
    raise error  # defeito nosso: vira 500 sem detalhe


async def _pool_exhausted(request: Request, error: Exception) -> JSONResponse:
    return problem(request.scope, 503, "unavailable")


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _app_error)
    app.add_exception_handler(RequestValidationError, _validation)
    app.add_exception_handler(HTTPException, _http)
    app.add_exception_handler(DBAPIError, _database)
    app.add_exception_handler(PoolTimeoutError, _pool_exhausted)
