import pytest
from sqlalchemy import Engine, text


@pytest.mark.parametrize(
    ("setting", "expected"),
    [
        ("statement_timeout", "5s"),
        ("lock_timeout", "3s"),
        ("idle_in_transaction_session_timeout", "10s"),
    ],
)
def test_application_connection_has_time_limits(
    app_engine: Engine, setting: str, expected: str
) -> None:
    with app_engine.connect() as connection:
        value = connection.execute(text("select current_setting(:name)"), {"name": setting})
        assert value.scalar_one() == expected
