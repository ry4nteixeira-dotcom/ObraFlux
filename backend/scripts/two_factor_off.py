"""Desliga a segunda etapa de quem perdeu o telefone e os códigos (SEC-28).

Uso, na pasta backend, com MIGRATION_DATABASE_URL (papel dono):
    python -m scripts.two_factor_off pessoa@exemplo.com

Confirme antes, por outro meio, que o pedido é mesmo da pessoa: é assim que um golpe começa.
"""

import os
import sys

from sqlalchemy import Engine, create_engine, text

from app.core.db import sqlalchemy_url


class UnknownAccount(RuntimeError):
    pass


def run(owner: Engine, email: str) -> None:
    with owner.begin() as db:
        found = db.execute(
            text("select id from users where lower(email) = lower(:email)"), {"email": email}
        ).scalar_one_or_none()
        if found is None:
            raise UnknownAccount("Nenhuma conta com este e-mail.")
        values = {"id": found}
        db.execute(text("delete from user_recovery_codes where user_id = :id"), values)
        db.execute(
            text(
                "update users set totp_nonce = null, totp_enabled_at = null, "
                "totp_last_step = null where id = :id"
            ),
            values,
        )
        db.execute(text("delete from sessions where user_id = :id"), values)
        db.execute(
            text(
                "insert into audit_log (organization_id, action, entity_type, entity_id) "
                "select organization_id, 'user.two_factor_removed_by_operator', 'user', :id "
                "from memberships where user_id = :id"
            ),
            values,
        )


def main(arguments: list[str]) -> None:
    if len(arguments) != 1:
        sys.exit("Uso: python -m scripts.two_factor_off EMAIL")
    url = os.environ.get("MIGRATION_DATABASE_URL")
    if not url:
        sys.exit("Variável ausente: MIGRATION_DATABASE_URL.")
    engine = create_engine(sqlalchemy_url(url), hide_parameters=True)
    try:
        run(engine, arguments[0])
    except UnknownAccount as error:
        sys.exit(str(error))
    finally:
        engine.dispose()
    print("Feito. A pessoa entra só com a senha e pode ligar a segunda etapa de novo.")


if __name__ == "__main__":
    main(sys.argv[1:])
