import pytest

from app.domain.errors import DecryptionFailed
from app.domain.ports import CellCipher
from app.infrastructure.crypto import (
    FernetCellCipher,
    MonoalphabeticCipher,
    RsaCellCipher,
    SaesCipher,
    VigenereCipher,
)
from app.infrastructure.crypto.classical import ALPHABET
from app.infrastructure.crypto.saes import (
    decrypt_block,
    encrypt_block,
    expand_key,
    gf_multiply,
    mix_columns,
    pad,
    shift_rows,
    unpad,
)

FERNET = FernetCellCipher()
RSA = RsaCellCipher()
SAES = SaesCipher()
VIGENERE = VigenereCipher()
MONO = MonoalphabeticCipher()
RSA_KEY = RSA.generate_key()
ALL: list[tuple[str, CellCipher, bytes]] = [
    ("fernet", FERNET, FERNET.generate_key()),
    ("rsa", RSA, RSA_KEY),
    ("saes", SAES, SAES.generate_key()),
    ("vigenere", VIGENERE, VIGENERE.generate_key()),
    ("monoalphabetic", MONO, MONO.generate_key()),
]
VALUES = ["Ayesha Khan", "35202-1234567-1", "ayesha.khan@example.com", "  padded  ", "لاہور", "x"]


# --- Every cipher ---
@pytest.mark.parametrize(("name", "cipher", "key"), ALL, ids=[item[0] for item in ALL])
@pytest.mark.parametrize("value", VALUES)
def test_every_cipher_round_trips(name: str, cipher: CellCipher, key: bytes, value: str) -> None:
    assert cipher.open(cipher.seal(value, key), key) == value


@pytest.mark.parametrize(("name", "cipher", "key"), ALL, ids=[item[0] for item in ALL])
def test_keys_normalize_and_have_stable_ids(name: str, cipher: CellCipher, key: bytes) -> None:
    assert cipher.normalize_key(b"  " + key + b"\r\n") == key
    assert cipher.key_id(key) == cipher.key_id(key)
    assert len(cipher.key_id(key)) == 12
    assert cipher.key_id(key) != cipher.key_id(cipher.generate_key())


@pytest.mark.parametrize(("name", "cipher", "key"), ALL, ids=[item[0] for item in ALL])
@pytest.mark.parametrize("raw", [b"", b"\xff\xfe", b"not a key!"])
def test_bad_keys_are_rejected(name: str, cipher: CellCipher, key: bytes, raw: bytes) -> None:
    assert cipher.normalize_key(raw) is None


@pytest.mark.parametrize(("name", "cipher", "key"), ALL, ids=[item[0] for item in ALL])
def test_sealed_values_do_not_show_the_plaintext(name: str, cipher: CellCipher, key: bytes) -> None:
    assert "35202-1234567-1" not in cipher.seal("35202-1234567-1", key)


# --- Fernet and RSA ---
@pytest.mark.parametrize(("cipher", "key"), [(FERNET, ALL[0][2]), (RSA, RSA_KEY)])
def test_modern_ciphers_are_randomized_and_detect_tampering(cipher: CellCipher, key: bytes) -> None:
    sealed = cipher.seal("Lahore", key)
    assert sealed != cipher.seal("Lahore", key)
    flipped = sealed[:10] + ("A" if sealed[10] != "A" else "B") + sealed[11:]
    with pytest.raises(DecryptionFailed):
        cipher.open(flipped, key)
    with pytest.raises(DecryptionFailed):
        cipher.open(sealed, cipher.generate_key())
    with pytest.raises(DecryptionFailed):
        cipher.open("not base64 !", key)


def test_rsa_splits_long_values_into_oaep_blocks() -> None:
    value = "Ayesha Khan " * 40
    sealed = RSA.seal(value, RSA_KEY)
    assert len(sealed) > 2 * 340
    assert RSA.open(sealed, RSA_KEY) == value


def test_rsa_key_id_comes_from_the_public_key() -> None:
    reformatted = RSA_KEY.replace(b"\n", b"\r\n")
    normalized = RSA.normalize_key(reformatted)
    assert normalized is not None
    assert RSA.key_id(normalized) == RSA.key_id(RSA_KEY)


# --- Simplified AES ---
@pytest.mark.parametrize(
    ("key", "plaintext", "ciphertext"),
    [(0xA73B, 0x6F6B, 0x0738), (0x4AF5, 0xD728, 0x24EC)],
)
def test_saes_matches_textbook_vectors(key: int, plaintext: int, ciphertext: int) -> None:
    keys = expand_key(key)
    assert encrypt_block(plaintext, keys) == ciphertext
    assert decrypt_block(ciphertext, keys) == plaintext


def test_saes_key_expansion_matches_the_textbook() -> None:
    assert expand_key(0xA73B) == (0xA73B, 0x1C27, 0x7651)


def test_saes_round_functions_invert() -> None:
    for state in range(0, 0x10000, 97):
        assert shift_rows(shift_rows(state)) == state
        assert mix_columns(mix_columns(state, (1, 4)), (9, 2)) == state


def test_gf_multiplication_uses_x4_plus_x_plus_1() -> None:
    assert gf_multiply(2, 8) == 0x3
    assert gf_multiply(4, 0xA) == 0xE
    assert gf_multiply(9, 1) == 9
    assert all(gf_multiply(a, 1) == a for a in range(16))


def test_saes_every_block_round_trips_for_one_key() -> None:
    keys = expand_key(0x2D55)
    assert all(decrypt_block(encrypt_block(b, keys), keys) == b for b in range(0x10000))


def test_saes_cells_use_cbc_with_a_fresh_iv() -> None:
    key = SAES.generate_key()
    first, second = SAES.seal("Lahore", key), SAES.seal("Lahore", key)
    assert first != second
    assert len(first) == 4 * (1 + 4)


@pytest.mark.parametrize("payload", ["", "abcd", "abc", "zzzzzzzz", "0000000000"])
def test_saes_rejects_malformed_payloads(payload: str) -> None:
    with pytest.raises(DecryptionFailed):
        SAES.open(payload, b"a73b")


def test_padding_round_trips_and_rejects_garbage() -> None:
    for data in (b"", b"a", b"ab", b"abc"):
        assert len(pad(data)) % 2 == 0
        assert unpad(pad(data)) == data
    for bad in (b"", b"a\x03", b"ab\x01\x02", b"\x00\x00"):
        with pytest.raises(DecryptionFailed):
            unpad(bad)


# --- Classical ciphers ---
def test_monoalphabetic_keys_are_permutations_of_the_alphabet() -> None:
    key = MONO.generate_key().decode()
    assert sorted(key) == sorted(ALPHABET)
    assert MONO.normalize_key(ALPHABET[1:].encode() + b"A") is not None
    assert MONO.normalize_key(ALPHABET[:-1].encode() + b"A") is None


def test_monoalphabetic_substitutes_each_character_the_same_way() -> None:
    key = MONO.generate_key()
    sealed = MONO.seal("aa-bb 11", key)
    assert sealed[0] == sealed[1]
    assert sealed[3] == sealed[4]
    assert sealed[2] == "-"
    assert sealed[5] == " "
    assert MONO.seal("Lahore", key) == MONO.seal("Lahore", key)


def test_vigenere_shifts_by_the_key_and_skips_other_characters() -> None:
    assert VIGENERE.seal("AAAA", b"BCD") == "BCDB"
    assert VIGENERE.seal("A-A", b"BC") == "B-C"
    assert VIGENERE.seal("9", b"B") == "A"
    assert VIGENERE.open("BCDB", b"BCD") == "AAAA"


def test_vigenere_keys_use_only_the_alphabet() -> None:
    assert VIGENERE.normalize_key(b"LEMON") == b"LEMON"
    assert VIGENERE.normalize_key(b"LE MON") is None
    assert VIGENERE.normalize_key(b"x" * 257) is None


def test_classical_ciphers_keep_non_alphabet_characters() -> None:
    for cipher in (MONO, VIGENERE):
        key = cipher.generate_key()
        assert cipher.seal("لاہور", key) == "لاہور"


def test_generated_keys_are_distinct() -> None:
    for _, cipher, _ in ALL:
        if cipher is SAES:
            continue
        assert len({cipher.generate_key() for _ in range(3)}) == 3


def test_saes_keys_cover_the_whole_key_space_format() -> None:
    keys = {SAES.generate_key() for _ in range(50)}
    assert all(len(key) == 4 for key in keys)
    assert all(SAES.normalize_key(key.upper()) == key for key in keys)
    assert len(keys) > 40
