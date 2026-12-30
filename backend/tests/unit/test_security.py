from app.core.security import hash_password, verify_password

PASSWORD = "uma senha bem comprida"


def test_password_is_stored_with_argon2id_and_the_agreed_cost() -> None:
    stored = hash_password(PASSWORD)

    assert stored.startswith("$argon2id$v=19$m=19456,t=2,p=1$")
    assert PASSWORD not in stored


def test_each_hash_has_its_own_salt() -> None:
    assert hash_password(PASSWORD) != hash_password(PASSWORD)


def test_only_the_right_password_is_accepted() -> None:
    stored = hash_password(PASSWORD)

    assert verify_password(stored, PASSWORD) is True
    assert verify_password(stored, PASSWORD + " ") is False


def test_damaged_hash_is_refused_without_error() -> None:
    assert verify_password("isto não é um hash", PASSWORD) is False
