"""Exclusão a pedido e encerramento de empresa (SEC-20).

Uso, na pasta backend, com MIGRATION_DATABASE_URL (papel dono):
    python -m scripts.privacy client|worker|user|company ID           mostra o que mudaria
    python -m scripts.privacy client|worker|user|company ID --apply   faz

O ID de cliente e de profissional aparece no endereço da tela dele. Nomes, contatos e textos que
identificam a pessoa são trocados; valores e datas ficam. Cada execução vira um registro na
auditoria. Não há como desfazer, e as cópias de segurança guardam os dados antigos por 30 dias.
"""

import json
import os
import sys
from collections.abc import Callable
from typing import Any
from uuid import UUID

from sqlalchemy import Connection, Engine, create_engine, text

from app.core.db import sqlalchemy_url
from app.core.security import hash_password, new_token

Counts = dict[str, int]
Step = Callable[[str, str], None]


class PrivacyError(RuntimeError):
    pass


def _step(db: Connection, counts: Counts, values: dict[str, Any]) -> Step:
    def run(table: str, statement: str) -> None:
        counts[table] = counts.get(table, 0) + db.execute(text(statement), values).rowcount

    return run


def _record(db: Connection, company: UUID, action: str, kind: str, target: UUID) -> None:
    db.execute(
        text(
            "insert into audit_log (organization_id, action, entity_type, entity_id) "
            "values (:company, :action, :kind, :target)"
        ),
        {"company": company, "action": action, "kind": kind, "target": target},
    )


def _found(db: Connection, query: str, target: UUID) -> Any:
    row = db.execute(text(query), {"id": target}).one_or_none()
    if row is None:
        raise PrivacyError("Nada encontrado com este ID.")
    return row


def _client(db: Connection, target: UUID, counts: Counts) -> None:
    found = _found(db, "select organization_id, name from clients where id = :id", target)
    company, name = found
    step = _step(db, counts, {"id": target, "company": company, "name": name})
    # o nome digitado à mão em uma conta; um homônimo cadastrado não é tocado
    same_name = (
        "(lower(counterparty) = lower(:name) and not exists (select 1 from clients c "
        "where c.organization_id = :company and c.id <> :id and lower(c.name) = lower(:name)))"
    )
    step(
        "finance_entries",
        "update finance_entries set counterparty = 'Cliente removido', "  # noqa: S608
        "description = 'Conta removida', "
        "cancel_reason = case when cancel_reason is null then null else 'Removido' end "
        # só trechos fixos são juntados; o que vem de fora entra por parâmetro
        f"where organization_id = :company and (client_id = :id or {same_name} "
        "or (direction = 'receivable' and project_id in "
        "(select id from projects where organization_id = :company and client_id = :id)))",
    )
    step(
        "change_requests",
        "update change_requests set description = 'Pedido removido' "
        "where organization_id = :company and project_id in "
        "(select id from projects where organization_id = :company and client_id = :id)",
    )
    step(
        "projects",
        "update projects set name = 'Obra ' || number, address = null "
        "where organization_id = :company and client_id = :id",
    )
    step(
        "budgets",
        "update budgets set title = 'Orçamento ' || number, decision_note = null, "
        "decided_by_name = case when decided_by_name is null then null else 'Nome removido' end, "
        "share_token_hash = null "
        "where organization_id = :company and client_id = :id",
    )
    step(
        "clients",
        "update clients set name = 'Cliente removido', document = null, email = null, "
        "phone = null, address = null, notes = null, "
        "archived_at = coalesce(archived_at, now()) where id = :id",
    )
    _record(db, company, "privacy.client_removed", "client", target)


def _worker(db: Connection, target: UUID, counts: Counts) -> None:
    company, name = _found(db, "select organization_id, name from workers where id = :id", target)
    step = _step(db, counts, {"id": target, "company": company, "name": name})
    step(
        "finance_entries",
        "update finance_entries set counterparty = 'Profissional removido' "
        "where organization_id = :company and (id in (select finance_entry_id from work_logs "
        "where organization_id = :company and worker_id = :id) "
        "or (lower(counterparty) = lower(:name) and not exists (select 1 from workers w "
        "where w.organization_id = :company and w.id <> :id and lower(w.name) = lower(:name))))",
    )
    step("project_workers", "update project_workers set role_note = null where worker_id = :id")
    step(
        "workers",
        "update workers set name = 'Profissional removido', phone = null, "
        "archived_at = coalesce(archived_at, now()) where id = :id",
    )
    _record(db, company, "privacy.worker_removed", "worker", target)


def _forget_account(db: Connection, target: UUID, counts: Counts) -> None:
    email = _found(db, "select email from users where id = :id", target)[0]
    values = {
        "id": target,
        "email": email,
        "gone": f"removido-{target}@invalid.example",
        # um hash de senha que ninguém conhece: a conta nunca mais abre
        "hash": hash_password(new_token()),
    }
    step = _step(db, counts, values)
    step("sessions", "delete from sessions where user_id = :id")
    step("user_tokens", "delete from user_tokens where user_id = :id")
    step("user_recovery_codes", "delete from user_recovery_codes where user_id = :id")
    step(
        "invitations",
        "update invitations set email = :gone, "
        "revoked_at = case when accepted_at is null then coalesce(revoked_at, now()) end "
        "where lower(email) = lower(:email)",
    )
    step(
        "memberships",
        "update memberships set disabled_at = coalesce(disabled_at, now()) where user_id = :id",
    )
    step(
        "users",
        "update users set email = :gone, name = 'Pessoa removida', password_hash = :hash, "
        "email_verified_at = null, totp_nonce = null, totp_enabled_at = null, "
        "totp_last_step = null where id = :id",
    )


def _user(db: Connection, target: UUID, counts: Counts) -> None:
    _found(db, "select id from users where id = :id", target)
    rows = db.execute(
        text("select organization_id, role, disabled_at from memberships where user_id = :id"),
        {"id": target},
    ).all()
    if any(row.role == "owner" and row.disabled_at is None for row in rows):
        raise PrivacyError(
            "É a pessoa proprietária de uma empresa: transfira a propriedade antes, "
            "ou encerre a empresa."
        )
    _forget_account(db, target, counts)
    for row in rows:
        _record(db, row.organization_id, "privacy.user_removed", "user", target)


# na ordem em que as referências permitem apagar
COMPANY_ROWS = (
    "work_logs",
    "project_workers",
    "project_members",
    "finance_entries",
    "project_stages",
    "budget_items",
    "budget_stages",
    "budgets",
    "change_requests",
    "projects",
    "workers",
    "clients",
    "invitations",
    "org_counters",
    "audit_log",
)


def _company(db: Connection, target: UUID, counts: Counts) -> None:
    _found(db, "select id from organizations where id = :id", target)
    values = {"id": target}
    step = _step(db, counts, values)
    people = (
        db.execute(
            text(
                "select user_id from memberships m where organization_id = :id and not exists "
                "(select 1 from memberships o where o.user_id = m.user_id "
                "and o.organization_id <> :id)"
            ),
            values,
        )
        .scalars()
        .all()
    )
    step(
        "budget_stages",
        "update budget_stages set target_stage_id = null where organization_id = :id",
    )
    step("sessions", "delete from sessions where organization_id = :id")
    for person in people:
        _forget_account(db, person, counts)
    for table in COMPANY_ROWS:
        step(table, f"delete from {table} where organization_id = :id")  # noqa: S608
    step("memberships", "delete from memberships where organization_id = :id")
    step(
        "organizations",
        "update organizations set name = 'Empresa encerrada', document = null, phone = null, "
        "email = null, cash_opening_balance = null, cash_opening_date = null where id = :id",
    )
    _record(db, target, "privacy.company_closed", "organization", target)


ACTIONS = {"client": _client, "worker": _worker, "user": _user, "company": _company}


def run(owner: Engine, kind: str, target: UUID, apply: bool) -> Counts:
    """Uma transação só. Sem `apply`, faz tudo e desfaz: os números são os de verdade."""
    counts: Counts = {}
    with owner.connect() as db:
        transaction = db.begin()
        ACTIONS[kind](db, target, counts)
        if apply:
            transaction.commit()
        else:
            transaction.rollback()
    return counts


def main(arguments: list[str]) -> None:
    apply = "--apply" in arguments
    rest = [value for value in arguments if value != "--apply"]
    if len(rest) != 2 or rest[0] not in ACTIONS:
        sys.exit("Uso: python -m scripts.privacy client|worker|user|company ID [--apply]")
    url = os.environ.get("MIGRATION_DATABASE_URL")
    if not url:
        sys.exit("Variável ausente: MIGRATION_DATABASE_URL.")
    engine = create_engine(sqlalchemy_url(url), hide_parameters=True)
    try:
        counts = run(engine, rest[0], UUID(rest[1]), apply)
    except (PrivacyError, ValueError) as error:
        sys.exit(str(error))
    finally:
        engine.dispose()
    print(json.dumps(counts, indent=2))
    print("Feito." if apply else "Nada foi alterado. Repita com --apply para fazer.")


if __name__ == "__main__":
    main(sys.argv[1:])
