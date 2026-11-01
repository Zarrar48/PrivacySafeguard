import zlib

import pytest

from app.domain.bundle import (
    MAGIC,
    BundleError,
    compress,
    decompress,
    key_file_bytes,
    normalize_key,
    pack_container,
    unpack_container,
    unwrap_token,
    wrap_token,
)
from app.domain.errors import DecryptionFailed
from app.infrastructure.crypto import FernetCipher

HEADER = {"format": "csv", "filename": "people.csv", "rows": 3}


# --- Container ---
def test_container_round_trip() -> None:
    blob = pack_container(HEADER, b"a,b\n1,2\n")
    header, payload = unpack_container(blob)
    assert header == HEADER
    assert payload == b"a,b\n1,2\n"


@pytest.mark.parametrize(
    "blob",
    [b"", b"\x00\x00", b"\x00\x00\x00\x00abc", b"\x00\x00\x00\xffshort", b"\x00\x00\x00\x03[1]"],
)
def test_malformed_containers_are_rejected(blob: bytes) -> None:
    with pytest.raises(BundleError):
        unpack_container(blob)


def test_non_json_and_non_object_headers_are_rejected() -> None:
    with pytest.raises(BundleError):
        unpack_container(b"\x00\x00\x00\x04\xff\xfe\xfd\xfcpayload")
    with pytest.raises(BundleError):
        unpack_container(b"\x00\x00\x00\x03[1]rest")


def test_oversized_header_length_is_rejected() -> None:
    with pytest.raises(BundleError):
        unpack_container((10_000_000).to_bytes(4, "big") + b"x" * 20)


# --- Compression ---
def test_compression_round_trip() -> None:
    data = b"hello world " * 1000
    assert decompress(compress(data)) == data


def test_decompression_bomb_is_capped() -> None:
    bomb = zlib.compress(b"\x00" * 5_000_000)
    with pytest.raises(BundleError):
        decompress(bomb, limit=1_000_000)


@pytest.mark.parametrize("blob", [b"not zlib", zlib.compress(b"abc")[:-3]])
def test_corrupt_compression_is_rejected(blob: bytes) -> None:
    with pytest.raises(BundleError):
        decompress(blob)


# --- Framing and keys ---
def test_token_framing() -> None:
    assert wrap_token(b"token") == MAGIC + b"token"
    assert unwrap_token(MAGIC + b"token") == b"token"
    for bad in (b"", MAGIC, b"PGUARD2\ntoken", b"token"):
        with pytest.raises(BundleError):
            unwrap_token(bad)


def test_key_normalization_accepts_fernet_keys_with_whitespace() -> None:
    key = FernetCipher().generate_key()
    assert normalize_key(key_file_bytes(key)) == key
    assert normalize_key(b"  " + key + b"\r\n") == key


@pytest.mark.parametrize("raw", [b"", b"short", b"x" * 44, b"a" * 43 + b"?", b"a" * 50])
def test_bad_key_formats_are_rejected(raw: bytes) -> None:
    with pytest.raises(BundleError):
        normalize_key(raw)


# --- Cipher ---
def test_cipher_round_trip() -> None:
    cipher = FernetCipher()
    key = cipher.generate_key()
    assert cipher.decrypt(cipher.encrypt(b"secret", key), key) == b"secret"


def test_keys_are_unique_per_call() -> None:
    cipher = FernetCipher()
    assert cipher.generate_key() != cipher.generate_key()


def test_wrong_key_fails_with_the_domain_error() -> None:
    cipher = FernetCipher()
    token = cipher.encrypt(b"secret", cipher.generate_key())
    with pytest.raises(DecryptionFailed):
        cipher.decrypt(token, cipher.generate_key())


def test_tampered_and_truncated_tokens_fail() -> None:
    cipher = FernetCipher()
    key = cipher.generate_key()
    token = bytearray(cipher.encrypt(b"secret", key))
    token[len(token) // 2] ^= 0x01
    with pytest.raises(DecryptionFailed):
        cipher.decrypt(bytes(token), key)
    with pytest.raises(DecryptionFailed):
        cipher.decrypt(bytes(token)[:20], key)


def test_garbage_key_fails_without_leaking() -> None:
    with pytest.raises(DecryptionFailed) as caught:
        FernetCipher().decrypt(b"gAAAA", b"not-a-key")
    assert "not-a-key" not in str(caught.value)
