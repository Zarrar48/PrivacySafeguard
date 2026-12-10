import base64
import binascii
import hashlib
import re
import secrets
from collections.abc import Sequence
from functools import lru_cache

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.domain.cells import KEY_ID_LENGTH
from app.domain.errors import DecryptionFailed
from app.infrastructure.crypto.batch import chunked

KEY_BITS = 2048
PUBLIC_EXPONENT = 65537
ALLOWED_BITS = frozenset({2048, 3072, 4096})
DATA_KEY_BITS = 256
NONCE_BYTES = 12
HYBRID_VERSION = "2"
PART_PATTERN = re.compile(r"[A-Za-z0-9_-]+={0,2}")
KEY_ID_CONTEXT = b"privacyguard rsa key id v1"
OAEP = padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)


@lru_cache(maxsize=16)
def _private_key(key: bytes) -> rsa.RSAPrivateKey:
    loaded = serialization.load_pem_private_key(key, password=None)
    if not isinstance(loaded, rsa.RSAPrivateKey) or loaded.key_size not in ALLOWED_BITS:
        raise ValueError
    return loaded


def _pem(private: rsa.RSAPrivateKey) -> bytes:
    return private.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii")


def _unb64(text: str) -> bytes:
    if PART_PATTERN.fullmatch(text) is None:
        raise DecryptionFailed
    return base64.urlsafe_b64decode(text)


# --- Hybrid sealing ---
# RSA-OAEP wraps one fresh AES-256-GCM key per batch; AES-GCM seals each cell.
def seal_batch(values: Sequence[str], private: rsa.RSAPrivateKey) -> list[str]:
    if not values:
        return []
    data_key = AESGCM.generate_key(bit_length=DATA_KEY_BITS)
    head = f"{HYBRID_VERSION}.{_b64(private.public_key().encrypt(data_key, OAEP))}."
    seal = AESGCM(data_key).encrypt
    nonces = secrets.token_bytes(NONCE_BYTES * len(values))
    sealed: list[str] = []
    for index, value in enumerate(values):
        nonce = nonces[index * NONCE_BYTES : (index + 1) * NONCE_BYTES]
        sealed.append(head + _b64(nonce + seal(nonce, value.encode("utf-8"), None)))
    return sealed


class _Opener:
    def __init__(self, private: rsa.RSAPrivateKey) -> None:
        self._private = private
        self._unwrapped: dict[str, AESGCM] = {}

    def open(self, payload: str) -> str:
        text = payload.strip()
        if text.startswith(f"{HYBRID_VERSION}."):
            return self._open_hybrid(text)
        return self._open_blocks(text)

    def _open_hybrid(self, text: str) -> str:
        parts = text.split(".")
        if len(parts) != 3:
            raise DecryptionFailed
        aead = self._unwrapped.get(parts[1])
        if aead is None:
            aead = AESGCM(self._private.decrypt(_unb64(parts[1]), OAEP))
            self._unwrapped[parts[1]] = aead
        sealed = _unb64(parts[2])
        nonce, body = sealed[:NONCE_BYTES], sealed[NONCE_BYTES:]
        return aead.decrypt(nonce, body, None).decode("utf-8")

    # Files from before the hybrid format hold raw RSA-OAEP blocks in every cell.
    def _open_blocks(self, text: str) -> str:
        sealed = _unb64(text)
        block = self._private.key_size // 8
        if not sealed or len(sealed) % block:
            raise DecryptionFailed
        plain = b"".join(
            self._private.decrypt(sealed[start : start + block], OAEP)
            for start in range(0, len(sealed), block)
        )
        return plain.decode("utf-8")


class RsaCellCipher:
    def generate_key(self) -> bytes:
        return _pem(rsa.generate_private_key(public_exponent=PUBLIC_EXPONENT, key_size=KEY_BITS))

    def normalize_key(self, raw: bytes) -> bytes | None:
        try:
            return _pem(_private_key(raw.strip()))
        except (ValueError, TypeError):
            return None

    def key_id(self, key: bytes) -> str:
        public = (
            _private_key(key)
            .public_key()
            .public_bytes(
                serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
            )
        )
        return hashlib.sha256(KEY_ID_CONTEXT + public).hexdigest()[:KEY_ID_LENGTH]

    def seal(self, value: str, key: bytes) -> str:
        return self.seal_many([value], key)[0]

    def open(self, payload: str, key: bytes) -> str:
        return self.open_many([payload], key)[0]

    def seal_many(self, values: Sequence[str], key: bytes) -> list[str]:
        private = _private_key(key)
        return chunked(values, lambda part: seal_batch(part, private))

    def open_many(self, payloads: Sequence[str], key: bytes) -> list[str]:
        try:
            opener = _Opener(_private_key(key))
            return [opener.open(payload) for payload in payloads]
        except (ValueError, TypeError, binascii.Error, InvalidTag):
            raise DecryptionFailed from None
