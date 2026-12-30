"""O contexto do RLS vale em toda transação da sessão (ARCHITECTURE, seção 6)."""

from collections.abc import Iterator
from uuid import UUID, uuid4

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.engine import URL
from sqlalchemy.orm import Session

from app.core.db import RequestContext, create_app_engine, create_session_factory

READ = text("select current_user_id(), current_org_id()")


@pytest.fixture
def engine(app_url: URL) -> Iterator[Engine]:
    # uma única conexão, para provar que o contexto não sobra para o próximo uso
    engine = create_app_engine(app_url.render_as_string(hide_password=False), pool_size=1)
    yield engine
    engine.dispose()


def read(session: Session) -> tuple[UUID | None, UUID | None]:
    user, organization = session.execute(READ).one()
    return user, organization


def test_every_transaction_of_the_session_has_the_context(engine: Engine) -> None:
    context = RequestContext(user_id=uuid4(), organization_id=uuid4())
    factory = create_session_factory(engine)

    with factory(info={"context": context}) as session:
        first = read(session)
        session.commit()
        second = read(session)

    assert first == second == (context.user_id, context.organization_id)


def test_context_does_not_leak_to_the_next_use(engine: Engine) -> None:
    factory = create_session_factory(engine)
    with factory(info={"context": RequestContext(uuid4(), uuid4())}) as session:
        read(session)
        session.commit()

    with factory() as session:
        assert read(session) == (None, None)


def test_user_without_active_company_sees_no_company(engine: Engine) -> None:
    context = RequestContext(user_id=uuid4(), organization_id=None)

    with create_session_factory(engine)(info={"context": context}) as session:
        assert read(session) == (context.user_id, None)
