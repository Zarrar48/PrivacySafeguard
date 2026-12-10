import json

import pytest

from app.domain.cells import (
    CellSealer,
    key_file_bytes,
    key_ids_in,
    open_dataset,
    parse_token,
    read_key_file,
)
from app.domain.entities import CellKey, Dataset
from app.domain.enums import CIPHER_METHODS, FileFormat
from app.domain.enums import ProtectionMethod as M
from app.domain.errors import DecryptionFailed, NothingToDecrypt
from app.infrastructure.crypto import build_ciphers

CIPHERS = build_ciphers()


def dataset(**columns: list[str]) -> Dataset:
    return Dataset(tuple(columns), dict(columns), FileFormat.CSV)


def sealer() -> CellSealer:
    return CellSealer(CIPHERS, lambda method: CIPHERS[method].generate_key())


def keys_of(source: CellSealer) -> dict[str, CellKey]:
    return {key.key_id: key for key in source.keys}


# --- Sealing ---
@pytest.mark.parametrize(
    ("method", "prefix"),
    [
        (M.FERNET, "PG1"),
        (M.RSA, "PGR"),
        (M.SAES, "PGS"),
        (M.VIGENERE, "PGV"),
        (M.MONOALPHABETIC, "PGM"),
    ],
)
def test_sealed_cells_name_their_cipher_and_key(method: M, prefix: str) -> None:
    source = sealer()
    cell = source.seal(method, "35202-1234567-1")
    key = source.keys[0]
    assert cell.startswith(f"{prefix}.{key.key_id}.")
    token = parse_token(cell)
    assert token is not None
    assert (token.method, token.key_id) == (method, key.key_id)


def test_one_key_per_cipher_is_made_on_first_use() -> None:
    source = sealer()
    source.seal(M.SAES, "a")
    source.seal(M.FERNET, "b")
    source.seal(M.SAES, "c")
    assert [key.method for key in source.keys] == [M.FERNET, M.SAES]


def test_text_cipher_tokens_keep_spaces_and_dots() -> None:
    source = sealer()
    cell = source.seal(M.VIGENERE, " Ayesha Khan. ")
    token = parse_token(cell)
    assert token is not None
    opened = CIPHERS[M.VIGENERE].open(token.payload, source.keys[0].material)
    assert opened == " Ayesha Khan. "


@pytest.mark.parametrize(
    "cell",
    [
        "",
        "Lahore",
        "PG1.abc.gAAAAA",
        "PG2.ee3e7356ffd2." + "A" * 60,
        "PG1.EE3E7356FFD2." + "A" * 60,
        "PGX.ee3e7356ffd2.abc",
        "=PG1.ee3e7356ffd2." + "A" * 60,
        "PGV.ee3e7356ffd2.",
    ],
)
def test_ordinary_values_are_not_tokens(cell: str) -> None:
    assert parse_token(cell) is None


# --- Opening ---
def test_files_mixing_every_cipher_open_with_their_keys() -> None:
    source = sealer()
    sealed = dataset(
        **{
            method.value: [source.seal(method, "Ayesha Khan"), "", source.seal(method, "لاہور")]
            for method in CIPHER_METHODS
        },
        department=["Finance", "HR", "IT"],
    )
    opened = open_dataset(sealed, keys_of(source), CIPHERS)
    for method in CIPHER_METHODS:
        assert opened.dataset.column(method.value) == ["Ayesha Khan", "", "لاہور"]
    assert opened.dataset.column("department") == ["Finance", "HR", "IT"]
    assert opened.columns == tuple(method.value for method in CIPHER_METHODS)
    assert opened.cells == 2 * len(CIPHER_METHODS)
    assert key_ids_in(sealed) == set(keys_of(source))


def test_missing_wrong_or_mismatched_keys_fail_with_one_error() -> None:
    source = sealer()
    sealed = dataset(name=[source.seal(M.FERNET, "Ayesha Khan")])
    key = source.keys[0]
    with pytest.raises(DecryptionFailed):
        open_dataset(sealed, {}, CIPHERS)
    swapped = CellKey(M.VIGENERE, key.key_id, b"LEMON")
    with pytest.raises(DecryptionFailed):
        open_dataset(sealed, {key.key_id: swapped}, CIPHERS)
    other = CellKey(M.FERNET, key.key_id, CIPHERS[M.FERNET].generate_key())
    with pytest.raises(DecryptionFailed):
        open_dataset(sealed, {key.key_id: other}, CIPHERS)


def test_files_without_tokens_have_nothing_to_decrypt() -> None:
    with pytest.raises(NothingToDecrypt):
        open_dataset(dataset(name=["Ayesha Khan"]), {}, CIPHERS)


# --- Key files ---
def test_key_files_list_every_key_and_read_back() -> None:
    source = sealer()
    for method in CIPHER_METHODS:
        source.seal(method, "x")
    raw = key_file_bytes(source.keys)
    payload = json.loads(raw)
    assert payload["format"] == "privacyguard-keys"
    assert [item["algorithm"] for item in payload["keys"]] == [m.value for m in CIPHER_METHODS]
    assert read_key_file(raw, CIPHERS) == keys_of(source)


def test_a_bare_key_is_matched_to_whichever_cipher_accepts_it() -> None:
    source = sealer()
    source.seal(M.SAES, "x")
    key = source.keys[0]
    found = read_key_file(key.material + b"\n", CIPHERS)
    assert found[key.key_id] == key


def test_old_fernet_key_files_still_read() -> None:
    key = CIPHERS[M.FERNET].generate_key()
    found = read_key_file(key + b"\n", CIPHERS)
    assert [item.method for item in found.values()] == [M.FERNET]


def test_legacy_algorithm_names_are_understood() -> None:
    key = CIPHERS[M.FERNET].generate_key().decode()
    raw = json.dumps(
        {"format": "privacyguard-keys", "keys": [{"algorithm": "encrypt", "key": key}]}
    )
    assert [item.method for item in read_key_file(raw.encode(), CIPHERS).values()] == [M.FERNET]


@pytest.mark.parametrize(
    "raw",
    [
        b"",
        b"\xff\xfe",
        b"not a key!",
        b"{not json",
        b'{"format": "other", "keys": []}',
        b'{"format": "privacyguard-keys", "keys": "x"}',
        b'{"format": "privacyguard-keys", "keys": []}',
        b'{"format": "privacyguard-keys", "keys": [1]}',
        b'{"format": "privacyguard-keys", "keys": [{"algorithm": "none", "key": "x"}]}',
        b'{"format": "privacyguard-keys", "keys": [{"algorithm": "rot13", "key": "x"}]}',
        b'{"format": "privacyguard-keys", "keys": [{"algorithm": "saes", "key": "xyz"}]}',
        b"[" * 5000,
    ],
)
def test_bad_key_files_fail_with_one_error(raw: bytes) -> None:
    with pytest.raises(DecryptionFailed):
        read_key_file(raw, CIPHERS)
