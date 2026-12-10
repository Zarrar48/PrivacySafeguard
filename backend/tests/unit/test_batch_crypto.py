import base64
from collections.abc import Iterator

import numpy as np
import pytest
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa

from app.domain.cells import CellSealer, open_dataset
from app.domain.entities import CellKey, Dataset
from app.domain.enums import CIPHER_METHODS, FileFormat
from app.domain.enums import ProtectionMethod as M
from app.domain.errors import DecryptionFailed
from app.domain.ports import CellCipher
from app.infrastructure.crypto import (
    CipherWorkers,
    FernetCellCipher,
    MonoalphabeticCipher,
    RsaCellCipher,
    SaesCipher,
    VigenereCipher,
    build_ciphers,
)
from app.infrastructure.crypto.batch import chain_plan, chunked
from app.infrastructure.crypto.saes import block_tables, decrypt_block, encrypt_block, expand_key

FERNET = FernetCellCipher()
RSA = RsaCellCipher()
RSA_KEY = RSA.generate_key()
EVERY: list[tuple[str, CellCipher, bytes]] = [
    ("fernet", FERNET, FERNET.generate_key()),
    ("rsa", RSA, RSA_KEY),
    ("saes", SaesCipher(), SaesCipher().generate_key()),
    ("vigenere", VigenereCipher(), VigenereCipher().generate_key()),
    ("monoalphabetic", MonoalphabeticCipher(), MonoalphabeticCipher().generate_key()),
]
MIXED = ["", "a", "x" * 15, "x" * 16, "x" * 17, "Ayesha Khan", "  padded  ", "لاہور 12", "y" * 600]
OAEP = padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)


# --- Batches ---
@pytest.mark.parametrize(("name", "cipher", "key"), EVERY, ids=[name for name, _, _ in EVERY])
def test_batches_round_trip_cells_of_every_length(
    name: str, cipher: CellCipher, key: bytes
) -> None:
    values = MIXED * 30
    sealed = cipher.seal_many(values, key)
    assert len(sealed) == len(values)
    assert cipher.open_many(sealed, key) == values
    assert [cipher.open(token, key) for token in sealed[: len(MIXED)]] == MIXED
    assert cipher.seal_many([], key) == []
    assert cipher.open_many([], key) == []


@pytest.mark.parametrize(
    "cipher", [VigenereCipher(), MonoalphabeticCipher()], ids=["vigenere", "monoalphabetic"]
)
def test_deterministic_ciphers_give_the_same_cell_alone_or_in_a_batch(cipher: CellCipher) -> None:
    key = cipher.generate_key()
    assert cipher.seal_many(MIXED, key) == [cipher.seal(value, key) for value in MIXED]


def test_vigenere_restarts_the_key_in_every_cell() -> None:
    cipher = VigenereCipher()
    assert cipher.seal_many(["abc", "abc", "a-b-c"], b"BCD") == ["bdf", "bdf", "b-d-f"]


def test_columns_longer_than_one_chunk_keep_their_order() -> None:
    cipher = SaesCipher()
    key = cipher.generate_key()
    values = [f"row {index}" for index in range(70_000)]
    assert cipher.open_many(cipher.seal_many(values, key), key) == values


def test_chunked_splits_and_rejoins_in_order() -> None:
    seen: list[int] = []

    def run(part: object) -> list[str]:
        items = list(part)  # type: ignore[call-overload]
        seen.append(len(items))
        return [item.upper() for item in items]

    assert chunked(["a", "b", "c", "d", "e"], run, size=2) == ["A", "B", "C", "D", "E"]
    assert seen == [2, 2, 1]


def test_chain_plan_orders_longest_cells_first() -> None:
    order, active = chain_plan(np.array([1, 3, 2], dtype=np.int64))
    assert order.tolist() == [1, 2, 0]
    assert active == [3, 2, 1]


# --- Simplified AES tables ---
def test_saes_tables_match_the_textbook_rounds_for_every_block() -> None:
    key = 0xA73B
    encrypt, decrypt = block_tables(key)
    rounds = expand_key(key)
    assert [int(word) for word in encrypt] == [
        encrypt_block(block, rounds) for block in range(1 << 16)
    ]
    assert [int(word) for word in decrypt] == [
        decrypt_block(block, rounds) for block in range(1 << 16)
    ]
    assert int(encrypt[0x6F6B]) == 0x0738


# --- Fernet ---
def test_fernet_tokens_open_with_the_reference_library_and_back() -> None:
    key = FERNET.generate_key()
    reference = Fernet(key)
    ours = FERNET.seal_many(MIXED, key)
    assert [reference.decrypt(token).decode("utf-8") for token in ours] == MIXED
    theirs = [reference.encrypt(value.encode("utf-8")).decode("ascii") for value in MIXED]
    assert FERNET.open_many(theirs, key) == MIXED


def test_fernet_batches_use_a_fresh_iv_per_cell() -> None:
    key = FERNET.generate_key()
    sealed = FERNET.seal_many(["same"] * 50, key)
    assert len(set(sealed)) == 50


@pytest.mark.parametrize(
    "mutate",
    [
        lambda token: token[:-6] + ("A" if token[-6] != "A" else "B") + token[-5:],
        lambda token: token[:30] + ("A" if token[30] != "A" else "B") + token[31:],
        lambda token: token[:-4],
        lambda token: "hAAAAA" + token[6:],
    ],
)
def test_a_changed_fernet_cell_fails_the_whole_batch(mutate: object) -> None:
    key = FERNET.generate_key()
    sealed = FERNET.seal_many(["Ayesha Khan", "Lahore"], key)
    sealed[1] = mutate(sealed[1])  # type: ignore[operator]
    with pytest.raises(DecryptionFailed):
        FERNET.open_many(sealed, key)


# --- RSA hybrid ---
def legacy_rsa_token(value: str, key: bytes) -> str:
    private = serialization.load_pem_private_key(key, password=None)
    assert isinstance(private, rsa.RSAPrivateKey)
    data = value.encode("utf-8")
    size = private.key_size // 8 - 66
    blocks = b"".join(
        private.public_key().encrypt(data[start : start + size], OAEP)
        for start in range(0, len(data), size)
    )
    return base64.urlsafe_b64encode(blocks).decode("ascii")


def test_rsa_cells_wrap_one_data_key_per_batch() -> None:
    first = RSA.seal_many(["Ayesha", "Bilal"], RSA_KEY)
    second = RSA.seal_many(["Ayesha"], RSA_KEY)
    assert all(token.startswith("2.") for token in first + second)
    assert first[0].split(".")[1] == first[1].split(".")[1]
    assert first[0].split(".")[1] != second[0].split(".")[1]
    assert RSA.open_many([first[1], second[0], first[0]], RSA_KEY) == ["Bilal", "Ayesha", "Ayesha"]


def test_rsa_cells_from_before_the_hybrid_format_still_open() -> None:
    value = "Ayesha Khan " * 30
    tokens = [legacy_rsa_token("Lahore", RSA_KEY), legacy_rsa_token(value, RSA_KEY)]
    assert RSA.open_many([*tokens, RSA.seal("new", RSA_KEY)], RSA_KEY) == ["Lahore", value, "new"]


@pytest.mark.parametrize(
    "token",
    [
        "2.AAAA.BBBB",
        "2.only-two",
        "2.a.b.c",
        "not base64 !",
    ],
)
def test_malformed_rsa_cells_fail_with_one_error(token: str) -> None:
    with pytest.raises(DecryptionFailed):
        RSA.open(token, RSA_KEY)


def test_a_changed_rsa_cell_or_another_key_fails() -> None:
    sealed = RSA.seal("Ayesha Khan", RSA_KEY)
    head, body = sealed.rsplit(".", 1)
    flipped = f"{head}.{body[:20]}{'A' if body[20] != 'A' else 'B'}{body[21:]}"
    with pytest.raises(DecryptionFailed):
        RSA.open(flipped, RSA_KEY)
    with pytest.raises(DecryptionFailed):
        RSA.open(sealed, RSA.generate_key())


# --- Worker pool ---
@pytest.fixture(scope="module")
def workers() -> Iterator[CipherWorkers]:
    pool = CipherWorkers(2, chunk=4)
    yield pool
    pool.close()


@pytest.mark.parametrize("method", [M.FERNET, M.RSA])
def test_worker_processes_seal_and_open_large_batches(workers: CipherWorkers, method: M) -> None:
    cipher = build_ciphers(workers)[method]
    key = cipher.generate_key()
    values = [f"Ayesha {index}" for index in range(21)]
    sealed = cipher.seal_many(values, key)
    assert build_ciphers()[method].open_many(sealed, key) == values
    assert cipher.open_many(sealed, key) == values
    sealed[13] = sealed[13][:-3] + "AAA"
    with pytest.raises(DecryptionFailed):
        cipher.open_many(sealed, key)


def test_a_disabled_pool_runs_in_process() -> None:
    pool = CipherWorkers(0, chunk=1)
    cipher = build_ciphers(pool)[M.FERNET]
    key = cipher.generate_key()
    assert cipher.open_many(cipher.seal_many(["a", "b", "c"], key), key) == ["a", "b", "c"]
    pool.close()


# --- Columns ---
def test_a_column_mixing_ciphers_and_keys_opens_in_groups() -> None:
    ciphers = build_ciphers()
    first = CellSealer(ciphers, lambda method: ciphers[method].generate_key())
    second = CellSealer(ciphers, lambda method: ciphers[method].generate_key())
    column = [
        *first.seal_column(M.SAES, ["a", "b"]),
        "plain",
        *second.seal_column(M.SAES, ["c"]),
        *first.seal_column(M.FERNET, ["d"]),
        "",
    ]
    keys: dict[str, CellKey] = {key.key_id: key for key in (*first.keys, *second.keys)}
    opened = open_dataset(Dataset(("x",), {"x": column}, FileFormat.CSV), keys, ciphers)
    assert opened.dataset.column("x") == ["a", "b", "plain", "c", "d", ""]
    assert opened.cells == 4


def test_every_cipher_method_has_a_batch_path() -> None:
    ciphers = build_ciphers()
    assert set(ciphers) == set(CIPHER_METHODS)
