import hashlib
import hmac
import json
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass

from app.domain.entities import CellKey, Dataset
from app.domain.enums import CIPHER_METHODS, LEGACY_METHODS, ProtectionMethod
from app.domain.errors import DecryptionFailed, NothingToDecrypt
from app.domain.ports import CellCipher

KEY_ID_LENGTH = 12
KEY_FILE_FORMAT = "privacyguard-keys"
KEY_FILE_VERSION = 1
TOKEN_PREFIX: dict[ProtectionMethod, str] = {
    ProtectionMethod.FERNET: "PG1",
    ProtectionMethod.RSA: "PGR",
    ProtectionMethod.SAES: "PGS",
    ProtectionMethod.VIGENERE: "PGV",
    ProtectionMethod.MONOALPHABETIC: "PGM",
}
PREFIX_METHOD = {prefix: method for method, prefix in TOKEN_PREFIX.items()}
TOKEN_PATTERN = re.compile(r"(PG[1RSVM])\.([0-9a-f]{12})\.(.+)\Z", re.DOTALL)

Ciphers = Mapping[ProtectionMethod, CellCipher]


# --- Keys ---
def secret_key_id(key: bytes, context: bytes) -> str:
    return hmac.new(key, context, hashlib.sha256).hexdigest()[:KEY_ID_LENGTH]


def method_named(name: str) -> ProtectionMethod:
    method = LEGACY_METHODS.get(name)
    if method is not None:
        return method
    try:
        return ProtectionMethod(name)
    except ValueError:
        raise DecryptionFailed from None


def cell_key(method: ProtectionMethod, raw: bytes, ciphers: Ciphers) -> CellKey | None:
    cipher = ciphers.get(method)
    material = None if cipher is None else cipher.normalize_key(raw)
    if cipher is None or material is None:
        return None
    return CellKey(method, cipher.key_id(material), material)


# --- Key files ---
def key_file_bytes(keys: Sequence[CellKey]) -> bytes:
    payload = {
        "format": KEY_FILE_FORMAT,
        "version": KEY_FILE_VERSION,
        "keys": [
            {
                "algorithm": key.method.value,
                "key_id": key.key_id,
                "key": key.material.decode("ascii"),
            }
            for key in keys
        ],
    }
    return (json.dumps(payload, indent=2) + "\n").encode("utf-8")


def _keys_from_json(text: str, ciphers: Ciphers) -> dict[str, CellKey]:
    try:
        payload = json.loads(text)
    except (ValueError, RecursionError):
        raise DecryptionFailed from None
    entries = payload.get("keys") if isinstance(payload, dict) else None
    if not isinstance(payload, dict) or payload.get("format") != KEY_FILE_FORMAT:
        raise DecryptionFailed
    if not isinstance(entries, list):
        raise DecryptionFailed
    found: dict[str, CellKey] = {}
    for entry in entries:
        algorithm = entry.get("algorithm") if isinstance(entry, dict) else None
        material = entry.get("key") if isinstance(entry, dict) else None
        if not isinstance(algorithm, str) or not isinstance(material, str):
            raise DecryptionFailed
        key = cell_key(method_named(algorithm), material.encode("utf-8"), ciphers)
        if key is None:
            raise DecryptionFailed
        found[key.key_id] = key
    return found


def _keys_from_text(raw: bytes, ciphers: Ciphers) -> dict[str, CellKey]:
    candidates = (cell_key(method, raw, ciphers) for method in CIPHER_METHODS)
    return {key.key_id: key for key in candidates if key is not None}


def read_key_file(raw: bytes, ciphers: Ciphers) -> dict[str, CellKey]:
    try:
        text = raw.decode("utf-8").strip()
    except UnicodeDecodeError:
        raise DecryptionFailed from None
    if text.startswith("{"):
        keys = _keys_from_json(text, ciphers)
    else:
        keys = _keys_from_text(text.encode("utf-8"), ciphers)
    if not keys:
        raise DecryptionFailed
    return keys


# --- Sealing ---
class CellSealer:
    def __init__(self, ciphers: Ciphers, new_key: Callable[[ProtectionMethod], bytes]) -> None:
        self._ciphers = ciphers
        self._new_key = new_key
        self._keys: dict[ProtectionMethod, CellKey] = {}

    @property
    def keys(self) -> tuple[CellKey, ...]:
        return tuple(self._keys[method] for method in CIPHER_METHODS if method in self._keys)

    def seal(self, method: ProtectionMethod, value: str) -> str:
        return self.seal_column(method, [value])[0]

    def seal_column(self, method: ProtectionMethod, values: Sequence[str]) -> list[str]:
        key = self._key_for(method)
        head = f"{TOKEN_PREFIX[method]}.{key.key_id}."
        return [head + payload for payload in self._ciphers[method].seal_many(values, key.material)]

    def _key_for(self, method: ProtectionMethod) -> CellKey:
        key = self._keys.get(method)
        if key is None:
            material = self._new_key(method)
            key = CellKey(method, self._ciphers[method].key_id(material), material)
            self._keys[method] = key
        return key


# --- Tokens ---
@dataclass(frozen=True, slots=True)
class CellToken:
    method: ProtectionMethod
    key_id: str
    payload: str


def parse_token(cell: str) -> CellToken | None:
    match = TOKEN_PATTERN.match(cell.lstrip())
    if match is None:
        return None
    return CellToken(PREFIX_METHOD[match.group(1)], match.group(2), match.group(3))


def key_ids_in(dataset: Dataset) -> set[str]:
    found: set[str] = set()
    for name in dataset.columns:
        for value in dataset.column(name):
            stripped = value.lstrip()
            if not stripped.startswith("PG"):
                continue
            match = TOKEN_PATTERN.match(stripped)
            if match is not None:
                found.add(match.group(2))
    return found


# --- Opening ---
@dataclass(frozen=True, slots=True)
class OpenedDataset:
    dataset: Dataset
    columns: tuple[str, ...]
    cells: int


# Cells are grouped by cipher and key so each group opens in one batch.
def _token_groups(values: Sequence[str]) -> dict[tuple[str, str], tuple[list[int], list[str]]]:
    groups: dict[tuple[str, str], tuple[list[int], list[str]]] = {}
    for index, value in enumerate(values):
        stripped = value.lstrip()
        if not stripped.startswith("PG"):
            continue
        match = TOKEN_PATTERN.match(stripped)
        if match is None:
            continue
        prefix, key_id, payload = match.groups()
        indices, payloads = groups.setdefault((prefix, key_id), ([], []))
        indices.append(index)
        payloads.append(payload)
    return groups


def _open_column(
    values: Sequence[str], keys: Mapping[str, CellKey], ciphers: Ciphers
) -> tuple[list[str], int] | None:
    groups = _token_groups(values)
    if not groups:
        return None
    opened = list(values)
    cells = 0
    for (prefix, key_id), (indices, payloads) in groups.items():
        method = PREFIX_METHOD[prefix]
        key = keys.get(key_id)
        cipher = ciphers.get(method)
        if key is None or cipher is None or key.method != method:
            raise DecryptionFailed
        for index, plain in zip(indices, cipher.open_many(payloads, key.material), strict=True):
            opened[index] = plain
        cells += len(indices)
    return opened, cells


def open_dataset(dataset: Dataset, keys: Mapping[str, CellKey], ciphers: Ciphers) -> OpenedDataset:
    replacements: dict[str, list[str]] = {}
    cells = 0
    for name in dataset.columns:
        result = _open_column(dataset.column(name), keys, ciphers)
        if result is not None:
            replacements[name], count = result
            cells += count
    if cells == 0:
        raise NothingToDecrypt
    return OpenedDataset(dataset.with_columns(replacements), tuple(replacements), cells)
