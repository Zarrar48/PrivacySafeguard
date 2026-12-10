import contextlib
import os
import re
import secrets
from pathlib import Path

ID_PATTERN = re.compile(r"^[0-9a-f]{32}$")
SUBDIRECTORIES = ("uploads", "jobs", "outputs", "vault")


# --- Identifiers ---
def is_valid_id(identifier: str) -> bool:
    return ID_PATTERN.fullmatch(identifier) is not None


# --- Layout ---
class StorageLayout:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.uploads = root / "uploads"
        self.jobs = root / "jobs"
        self.outputs = root / "outputs"
        self.vault = root / "vault"

    def ensure(self) -> None:
        for name in SUBDIRECTORIES:
            (self.root / name).mkdir(parents=True, exist_ok=True)


# --- Atomic writes ---
def write_atomic(path: Path, data: bytes) -> None:
    temporary = path.with_name(f".{path.name}.{secrets.token_hex(6)}.tmp")
    try:
        temporary.write_bytes(data)
        with contextlib.suppress(OSError):
            os.chmod(temporary, 0o600)
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def read_if_exists(path: Path) -> bytes | None:
    try:
        return path.read_bytes()
    except FileNotFoundError:
        return None
