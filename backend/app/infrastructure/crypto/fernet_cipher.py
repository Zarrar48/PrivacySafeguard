import base64
import binascii
import hmac
import re
import secrets
import time
from collections.abc import Sequence

import numpy as np
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

from app.domain.cells import secret_key_id
from app.domain.errors import DecryptionFailed
from app.infrastructure.crypto.batch import chain_plan, chunked, offsets, split_by_lengths

KEY_PATTERN = re.compile(rb"[A-Za-z0-9_-]{43}=")
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{40,}={0,2}")
KEY_ID_CONTEXT = b"privacyguard key id v1"
VERSION = b"\x80"
BLOCK = 16
HEADER = 9
MAC = 32
PADDING = tuple(bytes([BLOCK - size]) * (BLOCK - size) for size in range(BLOCK))


def _split_key(key: bytes) -> tuple[bytes, bytes]:
    raw = base64.urlsafe_b64decode(key)
    return raw[:BLOCK], raw[BLOCK:]


# --- Batched Fernet (spec version 0x80) ---
# Spec tokens; one AES call per block position for the whole batch.
def seal_chunk(values: Sequence[str], key: bytes) -> list[str]:
    if not values:
        return []
    signing, encryption = _split_key(key)
    padded = [data + PADDING[len(data) % BLOCK] for data in (v.encode("utf-8") for v in values)]
    counts = np.fromiter((len(item) // BLOCK for item in padded), np.int64, len(padded))
    plain = np.frombuffer(b"".join(padded), dtype=np.uint8).reshape(-1, BLOCK)
    ivs = secrets.token_bytes(BLOCK * len(values))
    starts = offsets(counts)
    sealed = np.empty_like(plain)
    block_cipher = Cipher(algorithms.AES(encryption), modes.ECB()).encryptor()  # noqa: S305
    order, actives = chain_plan(counts)
    previous = np.frombuffer(ivs, dtype=np.uint8).reshape(-1, BLOCK)[order]
    for position, active in enumerate(actives):
        rows = starts[order[:active]] + position
        mixed = (plain[rows] ^ previous[:active]).tobytes()
        previous = np.frombuffer(block_cipher.update(mixed), dtype=np.uint8).reshape(-1, BLOCK)
        sealed[rows] = previous
    bodies = split_by_lengths(sealed.tobytes(), counts * BLOCK)
    head = VERSION + int(time.time()).to_bytes(8, "big")
    digest, encode = hmac.digest, base64.urlsafe_b64encode
    tokens: list[str] = []
    for index, body in enumerate(bodies):
        parts = head + ivs[index * BLOCK : (index + 1) * BLOCK] + body
        tokens.append(encode(parts + digest(signing, parts, "sha256")).decode("ascii"))
    return tokens


# Every MAC is checked before any block is decrypted.
def open_chunk(payloads: Sequence[str], key: bytes) -> list[str]:
    if not payloads:
        return []
    signing, encryption = _split_key(key)
    tokens: list[bytes] = []
    for payload in payloads:
        text = payload.strip()
        if TOKEN_PATTERN.fullmatch(text) is None:
            raise DecryptionFailed
        data = base64.urlsafe_b64decode(text)
        body = len(data) - HEADER - BLOCK - MAC
        if data[:1] != VERSION or body < BLOCK or body % BLOCK:
            raise DecryptionFailed
        expected = hmac.digest(signing, data[:-MAC], "sha256")
        if not hmac.compare_digest(expected, data[-MAC:]):
            raise DecryptionFailed
        tokens.append(data)
    chained = b"".join(data[HEADER : -MAC - BLOCK] for data in tokens)
    blocks = b"".join(data[HEADER + BLOCK : -MAC] for data in tokens)
    block_cipher = Cipher(algorithms.AES(encryption), modes.ECB()).decryptor()  # noqa: S305
    plain = np.frombuffer(block_cipher.update(blocks), dtype=np.uint8) ^ np.frombuffer(
        chained, dtype=np.uint8
    )
    lengths = np.fromiter((len(data) - HEADER - BLOCK - MAC for data in tokens), np.int64)
    opened: list[str] = []
    for padded in split_by_lengths(plain.tobytes(), lengths):
        size = padded[-1]
        if not 1 <= size <= BLOCK or padded[-size:] != PADDING[BLOCK - size]:
            raise DecryptionFailed
        opened.append(padded[:-size].decode("utf-8"))
    return opened


class FernetCellCipher:
    def generate_key(self) -> bytes:
        return Fernet.generate_key()

    def normalize_key(self, raw: bytes) -> bytes | None:
        key = raw.strip()
        return key if KEY_PATTERN.fullmatch(key) else None

    def key_id(self, key: bytes) -> str:
        return secret_key_id(key, KEY_ID_CONTEXT)

    def seal(self, value: str, key: bytes) -> str:
        return self.seal_many([value], key)[0]

    def open(self, payload: str, key: bytes) -> str:
        return self.open_many([payload], key)[0]

    def seal_many(self, values: Sequence[str], key: bytes) -> list[str]:
        return chunked(values, lambda part: seal_chunk(part, key))

    def open_many(self, payloads: Sequence[str], key: bytes) -> list[str]:
        try:
            return chunked(payloads, lambda part: open_chunk(part, key))
        except (ValueError, TypeError, binascii.Error):
            raise DecryptionFailed from None
