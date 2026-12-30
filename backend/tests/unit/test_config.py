import pytest

from app.core.config import ConfigError, load_settings
from app.main import create_app

VALID = {
    "DATABASE_URL": "postgresql://obraflux_app:s3nh4-secreta@localhost:5432/obraflux",
    "APP_ENV": "development",
    "APP_ORIGIN": "http://localhost:5173",
    "THROTTLE_KEY": "chave-de-teste-com-mais-de-32-caracteres",
    "PUBLIC_LINK_KEY": "outra-chave-de-teste-com-mais-de-32-caracteres",
}


def test_valid_environment_loads_with_diag_off() -> None:
    settings = load_settings(VALID)

    assert settings.app_env == "development"
    assert settings.diag_enabled is False
    assert settings.version == "dev"


def test_version_is_the_deployed_commit() -> None:
    assert load_settings(VALID | {"RENDER_GIT_COMMIT": "abc123"}).version == "abc123"


@pytest.mark.parametrize("name", sorted(VALID))
@pytest.mark.parametrize("value", [None, ""])
def test_missing_variable_stops_the_start(name: str, value: str | None) -> None:
    environ = dict(VALID)
    if value is None:
        del environ[name]
    else:
        environ[name] = value

    with pytest.raises(ConfigError, match=name):
        load_settings(environ)


@pytest.mark.parametrize(
    ("name", "changes"),
    [
        ("APP_ENV", {"APP_ENV": "prod"}),
        ("APP_ORIGIN", {"APP_ORIGIN": "localhost"}),
        ("APP_ORIGIN", {"APP_ORIGIN": "https://exemplo.com/app"}),
        ("APP_ORIGIN", {"APP_ENV": "production"}),
        ("DATABASE_URL", {"DATABASE_URL": "mysql://u:s3nh4-secreta@localhost/x"}),
        ("DATABASE_URL", {"DATABASE_URL": "s3nh4-secreta"}),
        ("DIAG_ENABLED", {"DIAG_ENABLED": "talvez"}),
        ("THROTTLE_KEY", {"THROTTLE_KEY": "s3nh4-secreta"}),
        ("PUBLIC_LINK_KEY", {"PUBLIC_LINK_KEY": "s3nh4-secreta"}),
        ("CLIENT_IP_HOPS", {"CLIENT_IP_HOPS": "-1"}),
        ("CLIENT_IP_HOPS", {"CLIENT_IP_HOPS": "9"}),
        ("EMAIL_FROM", {"RESEND_API_KEY": "re_s3nh4-secreta"}),
    ],
)
def test_invalid_value_stops_the_start(name: str, changes: dict[str, str]) -> None:
    with pytest.raises(ConfigError, match=name) as error:
        load_settings(VALID | changes)

    assert "s3nh4-secreta" not in str(error.value)


def test_application_does_not_start_without_configuration(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in VALID:
        monkeypatch.delenv(name, raising=False)

    with pytest.raises(ConfigError):
        create_app()


def test_proxy_and_email_settings_start_off() -> None:
    settings = load_settings(VALID)

    assert settings.client_ip_hops == 0
    assert settings.resend_api_key is None
    assert settings.email_from is None
