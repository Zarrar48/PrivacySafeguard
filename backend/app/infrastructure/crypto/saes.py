import re
import secrets
from collections.abc import Sequence
from functools import lru_cache

import numpy as np
import numpy.typing as npt

from app.domain.cells import secret_key_id
from app.domain.errors import DecryptionFailed
from app.infrastructure.crypto.batch import chain_plan, chunked, offsets, split_by_lengths

SBOX = (0x9, 0x4, 0xA, 0xB, 0xD, 0x1, 0x8, 0x5, 0x6, 0x2, 0x0, 0x3, 0xC, 0xE, 0xF, 0x7)
INVERSE_SBOX = tuple(SBOX.index(nibble) for nibble in range(16))
ROUND_CONSTANTS = (0x80, 0x30)
MIX = (1, 4)
INVERSE_MIX = (9, 2)
FIELD_MODULUS = 0b10011
BLOCK_BYTES = 2
KEY_PATTERN = re.compile(r"[0-9a-f]{4}")
PAYLOAD_PATTERN = re.compile(r"(?:[0-9a-f]{4}){2,}")

RoundKeys = tuple[int, int, int]
Words = npt.NDArray[np.uint16]


# --- Block cipher ---
def gf_multiply(left: int, right: int) -> int:
    product = 0
    for _ in range(4):
        if right & 1:
            product ^= left
        right >>= 1
        left <<= 1
        if left & 0x10:
            left ^= FIELD_MODULUS
    return product & 0xF


def sub_nibbles(state: int, box: tuple[int, ...]) -> int:
    return sum(box[(state >> shift) & 0xF] << shift for shift in (12, 8, 4, 0))


# Swaps the two nibbles of the second row (nibbles 1 and 3).
def shift_rows(state: int) -> int:
    return (state & 0xF0F0) | ((state & 0x0F00) >> 8) | ((state & 0x000F) << 8)


def mix_columns(state: int, matrix: tuple[int, int]) -> int:
    same, other = matrix
    result = 0
    for shift in (8, 0):
        top = (state >> (shift + 4)) & 0xF
        bottom = (state >> shift) & 0xF
        new_top = gf_multiply(same, top) ^ gf_multiply(other, bottom)
        new_bottom = gf_multiply(other, top) ^ gf_multiply(same, bottom)
        result |= (new_top << (shift + 4)) | (new_bottom << shift)
    return result


def _g(word: int, constant: int) -> int:
    rotated = ((word << 4) | (word >> 4)) & 0xFF
    return ((SBOX[rotated >> 4] << 4) | SBOX[rotated & 0xF]) ^ constant


@lru_cache(maxsize=64)
def expand_key(key: int) -> RoundKeys:
    w0, w1 = key >> 8, key & 0xFF
    w2 = w0 ^ _g(w1, ROUND_CONSTANTS[0])
    w3 = w2 ^ w1
    w4 = w2 ^ _g(w3, ROUND_CONSTANTS[1])
    w5 = w4 ^ w3
    return key, (w2 << 8) | w3, (w4 << 8) | w5


def encrypt_block(block: int, keys: RoundKeys) -> int:
    state = block ^ keys[0]
    state = mix_columns(shift_rows(sub_nibbles(state, SBOX)), MIX) ^ keys[1]
    return shift_rows(sub_nibbles(state, SBOX)) ^ keys[2]


def decrypt_block(block: int, keys: RoundKeys) -> int:
    state = sub_nibbles(shift_rows(block ^ keys[2]), INVERSE_SBOX) ^ keys[1]
    state = mix_columns(state, INVERSE_MIX)
    return sub_nibbles(shift_rows(state), INVERSE_SBOX) ^ keys[0]


# --- Whole-codebook tables ---
GF_TABLE = np.array([[gf_multiply(left, right) for right in range(16)] for left in range(16)])
SBOX_WORDS = np.array(SBOX, dtype=np.uint16)
ALL_BLOCKS = np.arange(1 << 16, dtype=np.uint16)


def _sub_words(state: Words) -> Words:
    nibbles = [(state >> shift) & 0xF for shift in (12, 8, 4, 0)]
    high, upper, lower, low = (SBOX_WORDS[nibble] for nibble in nibbles)
    combined: Words = (high << 12) | (upper << 8) | (lower << 4) | low
    return combined


def _shift_words(state: Words) -> Words:
    shifted = (state & 0xF0F0) | ((state & 0x0F00) >> 8) | ((state & 0x000F) << 8)
    return shifted.astype(np.uint16)


def _mix_words(state: Words) -> Words:
    same, other = MIX
    result = np.zeros_like(state)
    for shift in (8, 0):
        top = (state >> (shift + 4)) & 0xF
        bottom = (state >> shift) & 0xF
        new_top = (GF_TABLE[same][top] ^ GF_TABLE[other][bottom]).astype(np.uint16)
        new_bottom = (GF_TABLE[other][top] ^ GF_TABLE[same][bottom]).astype(np.uint16)
        result |= (new_top << (shift + 4)) | (new_bottom << shift)
    return result


# A 16-bit block cipher is a permutation, so a key fits in two tables.
@lru_cache(maxsize=16)
def block_tables(key: int) -> tuple[Words, Words]:
    first, second, third = (np.uint16(word) for word in expand_key(key))
    state = _mix_words(_shift_words(_sub_words(ALL_BLOCKS ^ first))) ^ second
    encrypt = _shift_words(_sub_words(state)) ^ third
    decrypt = np.empty_like(encrypt)
    decrypt[encrypt] = ALL_BLOCKS
    encrypt.flags.writeable = False
    decrypt.flags.writeable = False
    return encrypt, decrypt


# --- Padding ---
def pad(data: bytes) -> bytes:
    size = BLOCK_BYTES - len(data) % BLOCK_BYTES
    return data + bytes([size]) * size


def unpad(data: bytes) -> bytes:
    size = data[-1] if data else 0
    if size not in (1, BLOCK_BYTES) or data[-size:] != bytes([size]) * size:
        raise DecryptionFailed
    return data[:-size]


# --- Batched CBC ---
def seal_chunk(values: Sequence[str], encrypt: Words) -> list[str]:
    if not values:
        return []
    padded = [pad(value.encode("utf-8")) for value in values]
    counts = np.fromiter((len(item) // BLOCK_BYTES for item in padded), np.int64, len(padded))
    plain = np.frombuffer(b"".join(padded), dtype=">u2").astype(np.uint16)
    sizes = counts + 1
    out_starts = offsets(sizes)
    in_starts = offsets(counts)
    out = np.empty(int(sizes.sum()), dtype=np.uint16)
    previous = np.frombuffer(secrets.token_bytes(BLOCK_BYTES * len(values)), dtype=np.uint16)
    out[out_starts] = previous
    order, actives = chain_plan(counts)
    previous = previous[order]
    for position, active in enumerate(actives):
        cells = order[:active]
        previous = encrypt[plain[in_starts[cells] + position] ^ previous[:active]]
        out[out_starts[cells] + 1 + position] = previous
    return split_by_lengths(out.astype(">u2").tobytes().hex(), sizes * 4)


def open_chunk(payloads: Sequence[str], decrypt: Words) -> list[str]:
    if not payloads:
        return []
    texts = [payload.strip() for payload in payloads]
    if not all(PAYLOAD_PATTERN.fullmatch(text) for text in texts):
        raise DecryptionFailed
    sizes = np.fromiter(map(len, texts), np.int64, len(texts)) // 4
    words = np.frombuffer(bytes.fromhex("".join(texts)), dtype=">u2").astype(np.uint16)
    chained = decrypt[words[1:]] ^ words[:-1]
    keep = np.ones(len(chained), dtype=bool)
    keep[offsets(sizes)[1:] - 1] = False
    plain = chained[keep].astype(">u2").tobytes()
    try:
        return [
            unpad(block).decode("utf-8")
            for block in split_by_lengths(plain, (sizes - 1) * BLOCK_BYTES)
        ]
    except UnicodeDecodeError:
        raise DecryptionFailed from None


# --- Cell cipher (CBC mode) ---
class SaesCipher:
    def generate_key(self) -> bytes:
        return f"{secrets.randbits(16):04x}".encode("ascii")

    def normalize_key(self, raw: bytes) -> bytes | None:
        try:
            text = raw.strip().decode("ascii").lower()
        except UnicodeDecodeError:
            return None
        return text.encode("ascii") if KEY_PATTERN.fullmatch(text) else None

    def key_id(self, key: bytes) -> str:
        return secret_key_id(key, b"privacyguard saes key id v1")

    def seal(self, value: str, key: bytes) -> str:
        return self.seal_many([value], key)[0]

    def open(self, payload: str, key: bytes) -> str:
        return self.open_many([payload], key)[0]

    def seal_many(self, values: Sequence[str], key: bytes) -> list[str]:
        encrypt, _ = block_tables(int(key, 16))
        return chunked(values, lambda part: seal_chunk(part, encrypt))

    def open_many(self, payloads: Sequence[str], key: bytes) -> list[str]:
        _, decrypt = block_tables(int(key, 16))
        return chunked(payloads, lambda part: open_chunk(part, decrypt))
