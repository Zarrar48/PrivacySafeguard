import json
import re
import zlib
from typing import Any

MAGIC = b"PGUARD1\n"
HEADER_LENGTH_BYTES = 4
MAX_HEADER_BYTES = 64 * 1024
MAX_DECOMPRESSED_BYTES = 200 * 1024 * 1024
KEY_PATTERN = re.compile(rb"^[A-Za-z0-9_-]{43}=$")
COMPRESSION_LEVEL = 6


class BundleError(ValueError):
    pass


# --- Container ---
def pack_container(header: dict[str, Any], payload: bytes) -> bytes:
    header_bytes = json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return len(header_bytes).to_bytes(HEADER_LENGTH_BYTES, "big") + header_bytes + payload


def unpack_container(blob: bytes) -> tuple[dict[str, Any], bytes]:
    if len(blob) < HEADER_LENGTH_BYTES:
        raise BundleError
    length = int.from_bytes(blob[:HEADER_LENGTH_BYTES], "big")
    end = HEADER_LENGTH_BYTES + length
    if length == 0 or length > MAX_HEADER_BYTES or end > len(blob):
        raise BundleError
    try:
        header = json.loads(blob[HEADER_LENGTH_BYTES:end])
    except (ValueError, UnicodeDecodeError):
        raise BundleError from None
    if not isinstance(header, dict):
        raise BundleError
    return header, blob[end:]


# --- Compression ---
def compress(data: bytes) -> bytes:
    return zlib.compress(data, COMPRESSION_LEVEL)


def decompress(data: bytes, limit: int = MAX_DECOMPRESSED_BYTES) -> bytes:
    decompressor = zlib.decompressobj()
    try:
        output = decompressor.decompress(data, limit)
    except zlib.error:
        raise BundleError from None
    if decompressor.unconsumed_tail or not decompressor.eof:
        raise BundleError
    return output


# --- File framing ---
def wrap_token(token: bytes) -> bytes:
    return MAGIC + token


def unwrap_token(file_bytes: bytes) -> bytes:
    if not file_bytes.startswith(MAGIC) or len(file_bytes) == len(MAGIC):
        raise BundleError
    return file_bytes[len(MAGIC) :]


# --- Keys ---
def normalize_key(raw: bytes) -> bytes:
    key = raw.strip()
    if KEY_PATTERN.fullmatch(key) is None:
        raise BundleError
    return key


def key_file_bytes(key: bytes) -> bytes:
    return key + b"\n"
