import secrets
import string
from collections.abc import Sequence
from functools import lru_cache

import numpy as np
import numpy.typing as npt

from app.domain.cells import secret_key_id
from app.infrastructure.crypto.batch import chunked, split_by_lengths

ALPHABET = string.ascii_uppercase + string.ascii_lowercase + string.digits
POSITION = {character: index for index, character in enumerate(ALPHABET)}
VIGENERE_KEY_LENGTH = 16
MAX_VIGENERE_KEY = 256
ALPHABET_CODES = np.array([ord(character) for character in ALPHABET], dtype=np.uint32)
ASCII_POSITION = np.full(128, -1, dtype=np.int32)
ASCII_POSITION[ALPHABET_CODES] = np.arange(len(ALPHABET), dtype=np.int32)
UTF32 = "utf-32-le"


def _text(raw: bytes) -> str | None:
    try:
        return raw.strip().decode("ascii")
    except UnicodeDecodeError:
        return None


# --- Monoalphabetic substitution ---
@lru_cache(maxsize=32)
def _translation(source: str, target: str) -> dict[int, int]:
    return str.maketrans(source, target)


class MonoalphabeticCipher:
    def generate_key(self) -> bytes:
        letters = list(ALPHABET)
        secrets.SystemRandom().shuffle(letters)
        return "".join(letters).encode("ascii")

    def normalize_key(self, raw: bytes) -> bytes | None:
        text = _text(raw)
        if text is None or len(text) != len(ALPHABET) or set(text) != set(ALPHABET):
            return None
        return text.encode("ascii")

    def key_id(self, key: bytes) -> str:
        return secret_key_id(key, b"privacyguard monoalphabetic key id v1")

    def seal(self, value: str, key: bytes) -> str:
        return self.seal_many([value], key)[0]

    def open(self, payload: str, key: bytes) -> str:
        return self.open_many([payload], key)[0]

    def seal_many(self, values: Sequence[str], key: bytes) -> list[str]:
        table = _translation(ALPHABET, key.decode("ascii"))
        return [value.translate(table) for value in values]

    def open_many(self, payloads: Sequence[str], key: bytes) -> list[str]:
        table = _translation(key.decode("ascii"), ALPHABET)
        return [payload.translate(table) for payload in payloads]


# --- Vigenere (polyalphabetic) ---
class VigenereCipher:
    def generate_key(self) -> bytes:
        return "".join(secrets.choice(ALPHABET) for _ in range(VIGENERE_KEY_LENGTH)).encode()

    def normalize_key(self, raw: bytes) -> bytes | None:
        text = _text(raw)
        if text is None or not 0 < len(text) <= MAX_VIGENERE_KEY:
            return None
        if any(character not in POSITION for character in text):
            return None
        return text.encode("ascii")

    def key_id(self, key: bytes) -> str:
        return secret_key_id(key, b"privacyguard vigenere key id v1")

    def seal(self, value: str, key: bytes) -> str:
        return self.seal_many([value], key)[0]

    def open(self, payload: str, key: bytes) -> str:
        return self.open_many([payload], key)[0]

    def seal_many(self, values: Sequence[str], key: bytes) -> list[str]:
        return chunked(values, lambda part: shift_many(part, key, 1))

    def open_many(self, payloads: Sequence[str], key: bytes) -> list[str]:
        return chunked(payloads, lambda part: shift_many(part, key, -1))


# Only alphabet characters move the key forward, and each cell starts at key[0].
def shift_many(values: Sequence[str], key: bytes, direction: int) -> list[str]:
    lengths = np.fromiter(map(len, values), dtype=np.int64, count=len(values))
    joined = "".join(values)
    if not joined:
        return list(values)
    codes = np.frombuffer(joined.encode(UTF32, "surrogatepass"), dtype=np.uint32)
    index = np.full(codes.shape, -1, dtype=np.int32)
    ascii_chars = codes < len(ASCII_POSITION)
    index[ascii_chars] = ASCII_POSITION[codes[ascii_chars]]
    letters = index >= 0
    seen = np.concatenate(([0], np.cumsum(letters, dtype=np.int64)))
    starts = np.concatenate(([0], np.cumsum(lengths)[:-1]))
    step = seen[1:] - 1 - np.repeat(seen[starts], lengths)
    shifts = _shifts(key)
    moved = (index + direction * shifts[step % len(shifts)]) % len(ALPHABET)
    result: npt.NDArray[np.uint32] = np.where(letters, ALPHABET_CODES[moved], codes)
    text = result.astype(np.uint32).tobytes().decode(UTF32, "surrogatepass")
    return split_by_lengths(text, lengths)


@lru_cache(maxsize=32)
def _shifts(key: bytes) -> npt.NDArray[np.int32]:
    return np.array([POSITION[character] for character in key.decode("ascii")], dtype=np.int32)
