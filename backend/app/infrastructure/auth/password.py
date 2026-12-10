import base64
import hashlib
import hmac
import secrets

SCHEME = "scrypt"
COST = 2**15
BLOCK_SIZE = 8
PARALLELISM = 1
SALT_BYTES = 16
DIGEST_BYTES = 32
MAX_MEMORY = 64 * 1024 * 1024
FIELD_COUNT = 6


# --- Encoding ---
def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _derive(password: str, salt: bytes, cost: int, block_size: int, parallelism: int) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=cost,
        r=block_size,
        p=parallelism,
        maxmem=MAX_MEMORY,
        dklen=DIGEST_BYTES,
    )


class ScryptPasswordHasher:
    def hash(self, password: str) -> str:
        salt = secrets.token_bytes(SALT_BYTES)
        digest = _derive(password, salt, COST, BLOCK_SIZE, PARALLELISM)
        return f"{SCHEME}${COST}${BLOCK_SIZE}${PARALLELISM}${_b64(salt)}${_b64(digest)}"

    def verify(self, password: str, encoded: str) -> bool:
        parts = encoded.split("$")
        if len(parts) != FIELD_COUNT or parts[0] != SCHEME:
            return False
        try:
            cost, block_size, parallelism = (int(part) for part in parts[1:4])
            salt, expected = _unb64(parts[4]), _unb64(parts[5])
            actual = _derive(password, salt, cost, block_size, parallelism)
        except ValueError:
            return False
        return hmac.compare_digest(actual, expected)
