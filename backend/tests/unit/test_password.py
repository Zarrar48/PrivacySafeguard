import pytest

from app.infrastructure.auth import ScryptPasswordHasher

HASHER = ScryptPasswordHasher()


def test_hashes_are_salted_and_verify() -> None:
    first = HASHER.hash("correct horse battery")
    second = HASHER.hash("correct horse battery")
    assert first != second
    assert first.startswith("scrypt$32768$8$1$")
    assert "correct horse" not in first
    assert HASHER.verify("correct horse battery", first)
    assert not HASHER.verify("correct horse batterY", first)


@pytest.mark.parametrize(
    "encoded",
    ["", "plain", "bcrypt$1$2$3$4$5", "scrypt$x$8$1$AAAA$AAAA", "scrypt$16$8$1$!!$AAAA"],
)
def test_malformed_hashes_never_verify(encoded: str) -> None:
    assert not HASHER.verify("anything", encoded)
