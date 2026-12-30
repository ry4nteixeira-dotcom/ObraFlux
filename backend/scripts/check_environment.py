"""Confere, no banco de verdade, o que a proteção entre empresas exige (SEC-02, SEC-03).

Uso, na pasta backend:
    uv run python -m scripts.check_environment

DATABASE_URL é o papel da aplicação, pela mesma conexão que ela usa (no Neon, o pooler).
MIGRATION_DATABASE_URL é o dono, que cria uma tabela de prova e a apaga ao final.
"""

import os
import secrets
import sys
from uuid import UUID, uuid4

from sqlalchemy import Column, Engine, MetaData, Table, Text, Uuid, select, text
from sqlalchemy.exc import ProgrammingError

from app.core.db import (
    RequestContext,
    UnsafeDatabaseRole,
    check_role,
    create_app_engine,
    create_session_factory,
)

# os mesmos de scripts/create_app_role.sql (RNF-12)
TIMEOUTS = {
    "statement_timeout": "5s",
    "lock_timeout": "3s",
    "idle_in_transaction_session_timeout": "10s",
}
DENIED = "42501"


class _Accepted(Exception):
    """A escrita que devia ser recusada passou; serve para desfazê-la."""


def _probe(app: Engine, table: Table, mine: UUID, other: UUID) -> list[str]:
    sessions = create_session_factory(app)

    def visible(organization: UUID | None) -> set[str]:
        info = {} if organization is None else {"context": RequestContext(uuid4(), organization)}
        with sessions(info=info) as session:
            return set(session.execute(select(table.c.label)).scalars())

    problems = []
    if visible(mine) != {"minha"} or visible(other) != {"outra"}:
        problems.append("Uma empresa não vê só as próprias linhas: vaza dado de outra empresa.")
    if visible(None):
        problems.append(
            "Sem empresa definida ainda há linhas visíveis, inclusive de outra empresa."
        )
    try:
        context = {"context": RequestContext(uuid4(), mine)}
        with sessions(info=context) as session, session.begin():
            session.execute(table.insert().values(organization_id=other, label="intrusa"))
            raise _Accepted
    except _Accepted:
        problems.append("Uma empresa consegue gravar em nome de outra empresa.")
    except ProgrammingError as error:
        if getattr(error.orig, "sqlstate", None) != DENIED:
            raise
    return problems


def _isolation(app: Engine, owner: Engine, role: str) -> list[str]:
    table = Table(
        f"env_check_{secrets.token_hex(6)}",
        MetaData(),
        Column("organization_id", Uuid, nullable=False),
        Column("label", Text, nullable=False),
        schema="public",
    )
    mine, other = uuid4(), uuid4()
    # tudo numa transação: se algo falhar aqui, a tabela nem chega a existir
    with owner.begin() as connection:
        quote = connection.dialect.identifier_preparer.quote
        name = f"public.{quote(table.name)}"
        table.create(connection)
        connection.execute(text(f"alter table {name} enable row level security"))
        connection.execute(
            text(
                f"create policy env_check on {name} "
                "using (organization_id = current_org_id()) "
                "with check (organization_id = current_org_id())"
            )
        )
        connection.execute(text(f"grant select, insert on {name} to {quote(role)}"))
        connection.execute(
            table.insert(),
            [
                {"organization_id": mine, "label": "minha"},
                {"organization_id": other, "label": "outra"},
            ],
        )
    try:
        return _probe(app, table, mine, other)
    finally:
        with owner.begin() as connection:
            table.drop(connection)


def check(app_url: str, owner_url: str) -> list[str]:
    """Devolve o que está errado; lista vazia é ambiente aprovado."""
    app = create_app_engine(app_url)
    owner = create_app_engine(owner_url, pool_size=1)
    problems: list[str] = []
    try:
        try:
            check_role(app)
        except UnsafeDatabaseRole as error:
            problems.append(str(error))
        with app.connect() as connection:
            role = str(connection.execute(text("select current_user")).scalar_one())
            setting = text("select current_setting(:name)")
            for name, expected in TIMEOUTS.items():
                actual = connection.execute(setting, {"name": name}).scalar_one()
                if actual != expected:
                    problems.append(f"{name} está em {actual}; o esperado é {expected}.")
        return problems + _isolation(app, owner, role)
    finally:
        app.dispose()
        owner.dispose()


def main() -> None:
    try:
        app_url, owner_url = os.environ["DATABASE_URL"], os.environ["MIGRATION_DATABASE_URL"]
    except KeyError as missing:
        sys.exit(f"Variável ausente: {missing.args[0]}.")
    try:
        problems = check(app_url, owner_url)
    except Exception as error:
        # só o tipo: a mensagem do driver pode trazer endereço e usuário do banco
        sys.exit(
            f"A conferência não terminou ({type(error).__name__}). "
            "Confira DATABASE_URL, MIGRATION_DATABASE_URL e se as migrações rodaram."
        )
    for problem in problems:
        print(f"FALHA: {problem}")
    if problems:
        sys.exit(1)
    print("Ambiente conferido: papel restrito, tempos máximos e isolamento entre empresas.")


if __name__ == "__main__":
    main()
