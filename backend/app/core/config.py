"""Variáveis de ambiente (docs/ARCHITECTURE.md, seção 10). Valor ausente impede a subida."""

import os
from collections.abc import Mapping
from typing import Literal
from urllib.parse import urlsplit

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    ValidationError,
    ValidationInfo,
    field_validator,
)

from app.core.db import sqlalchemy_url

# nome do campo -> variável de ambiente
VARIABLES = {
    "app_env": "APP_ENV",
    "database_url": "DATABASE_URL",
    "app_origin": "APP_ORIGIN",
    "diag_enabled": "DIAG_ENABLED",
    "version": "RENDER_GIT_COMMIT",
    "throttle_key": "THROTTLE_KEY",
    "public_link_key": "PUBLIC_LINK_KEY",
    "client_ip_hops": "CLIENT_IP_HOPS",
    "resend_api_key": "RESEND_API_KEY",
    "email_from": "EMAIL_FROM",
    "alert_email": "ALERT_EMAIL",
}


class ConfigError(RuntimeError):
    pass


class Settings(BaseModel):
    model_config = ConfigDict(frozen=True)

    app_env: Literal["development", "test", "production"]
    database_url: SecretStr
    app_origin: str
    diag_enabled: bool = False
    version: str = Field(default="dev")
    # HMAC das chaves do limite de tentativas (SEC-06)
    throttle_key: SecretStr = Field(min_length=32)
    # HMAC dos links de proposta (SEC-10): trocar esta chave invalida todos os que já saíram
    public_link_key: SecretStr = Field(min_length=32)
    # quantos proxies confiáveis põem o IP em X-Forwarded-For (SEC-23); 0 ignora o cabeçalho
    client_ip_hops: int = Field(default=0, ge=0, le=5)
    # sem chave, o e-mail não sai: fora de produção ele é impresso no terminal
    resend_api_key: SecretStr | None = None
    email_from: str | None = Field(default=None, validate_default=True)
    # quem recebe o aviso de erro inesperado; vazio, ninguém
    alert_email: str | None = Field(default=None, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

    @field_validator("database_url")
    @classmethod
    def _postgres_url(cls, value: SecretStr) -> SecretStr:
        try:
            driver = sqlalchemy_url(value.get_secret_value()).drivername
        except Exception:  # a mensagem original repetiria a URL, com a senha
            driver = ""
        if driver != "postgresql+psycopg":
            raise ValueError("precisa ser uma URL postgresql://")
        return value

    @field_validator("app_origin")
    @classmethod
    def _origin(cls, value: str, info: ValidationInfo) -> str:
        parts = urlsplit(value)
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise ValueError("precisa ser como https://endereco")
        if parts.path or parts.query or parts.fragment:
            raise ValueError("é só a origem, sem caminho nem barra no final")
        if info.data.get("app_env") == "production" and parts.scheme != "https":
            raise ValueError("em produção precisa ser https")
        return value

    @field_validator("email_from")
    @classmethod
    def _sender(cls, value: str | None, info: ValidationInfo) -> str | None:
        if info.data.get("resend_api_key") is not None and not value:
            raise ValueError("obrigatório quando há RESEND_API_KEY")
        return value


def load_settings(environ: Mapping[str, str] = os.environ) -> Settings:
    values = {field: environ[name] for field, name in VARIABLES.items() if environ.get(name)}
    try:
        return Settings.model_validate(values)
    except ValidationError as error:
        # só o nome da variável e o motivo: o valor pode ser um segredo (SEC-11)
        problems = "; ".join(
            f"{VARIABLES[str(item['loc'][0])]}: {item['msg']}"
            for item in error.errors(include_input=False, include_url=False)
        )
        raise ConfigError(f"Configuração inválida. {problems}") from None
