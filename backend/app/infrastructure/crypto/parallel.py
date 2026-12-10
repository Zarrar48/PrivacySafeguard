import multiprocessing
import threading
from collections.abc import Callable, Sequence
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from functools import lru_cache
from itertools import repeat

import numpy as np

from app.domain.enums import ProtectionMethod
from app.domain.errors import DecryptionFailed
from app.domain.ports import CellCipher
from app.infrastructure.crypto.batch import split_by_lengths
from app.infrastructure.crypto.classical import MonoalphabeticCipher, VigenereCipher
from app.infrastructure.crypto.fernet_cipher import FernetCellCipher
from app.infrastructure.crypto.rsa_cipher import RsaCellCipher
from app.infrastructure.crypto.saes import SaesCipher

PARALLEL_CHUNK = 32_768
SEAL = "seal"
OPEN = "open"

Batch = Callable[[Sequence[str]], list[str]]
Packed = tuple[str, bytes]


def local_ciphers() -> dict[ProtectionMethod, CellCipher]:
    return {
        ProtectionMethod.FERNET: FernetCellCipher(),
        ProtectionMethod.RSA: RsaCellCipher(),
        ProtectionMethod.SAES: SaesCipher(),
        ProtectionMethod.VIGENERE: VigenereCipher(),
        ProtectionMethod.MONOALPHABETIC: MonoalphabeticCipher(),
    }


@lru_cache(maxsize=1)
def _worker_ciphers() -> dict[ProtectionMethod, CellCipher]:
    return local_ciphers()


# One string plus cell lengths crosses processes faster than a list.
def pack(values: Sequence[str]) -> Packed:
    lengths = np.fromiter(map(len, values), dtype=np.int64, count=len(values))
    return "".join(values), lengths.tobytes()


def unpack(packed: Packed) -> list[str]:
    text, lengths = packed
    return split_by_lengths(text, np.frombuffer(lengths, dtype=np.int64))


# Runs in a worker process; a failed decryption comes back as None.
def run_chunk(method: str, action: str, packed: Packed, key: bytes) -> Packed | None:
    cipher = _worker_ciphers()[ProtectionMethod(method)]
    values = unpack(packed)
    try:
        if action == SEAL:
            return pack(cipher.seal_many(values, key))
        return pack(cipher.open_many(values, key))
    except DecryptionFailed:
        return None


# --- Worker pool ---
class CipherWorkers:
    def __init__(self, workers: int, chunk: int = PARALLEL_CHUNK) -> None:
        self._workers = workers
        self._chunk = chunk
        self._lock = threading.Lock()
        self._executor: ProcessPoolExecutor | None = None

    def run(
        self,
        method: ProtectionMethod,
        action: str,
        values: Sequence[str],
        key: bytes,
        local: Batch,
    ) -> list[str]:
        if self._workers < 2 or len(values) < 2 * self._chunk:
            return local(values)
        parts = [
            pack(values[start : start + self._chunk])
            for start in range(0, len(values), self._chunk)
        ]
        try:
            results = list(
                self._pool().map(
                    run_chunk, repeat(method.value), repeat(action), parts, repeat(key)
                )
            )
        except (BrokenProcessPool, OSError):
            self.close()
            return local(values)
        combined: list[str] = []
        for part in results:
            if part is None:
                raise DecryptionFailed
            combined.extend(unpack(part))
        return combined

    def _pool(self) -> ProcessPoolExecutor:
        with self._lock:
            if self._executor is None:
                self._executor = ProcessPoolExecutor(
                    max_workers=self._workers, mp_context=multiprocessing.get_context("spawn")
                )
            return self._executor

    def close(self) -> None:
        with self._lock:
            executor, self._executor = self._executor, None
        if executor is not None:
            executor.shutdown(wait=False, cancel_futures=True)


class ParallelCipher:
    def __init__(self, method: ProtectionMethod, inner: CellCipher, workers: CipherWorkers) -> None:
        self._method = method
        self._inner = inner
        self._workers = workers

    def generate_key(self) -> bytes:
        return self._inner.generate_key()

    def normalize_key(self, raw: bytes) -> bytes | None:
        return self._inner.normalize_key(raw)

    def key_id(self, key: bytes) -> str:
        return self._inner.key_id(key)

    def seal(self, value: str, key: bytes) -> str:
        return self._inner.seal(value, key)

    def open(self, payload: str, key: bytes) -> str:
        return self._inner.open(payload, key)

    def seal_many(self, values: Sequence[str], key: bytes) -> list[str]:
        return self._workers.run(
            self._method, SEAL, values, key, lambda part: self._inner.seal_many(part, key)
        )

    def open_many(self, payloads: Sequence[str], key: bytes) -> list[str]:
        return self._workers.run(
            self._method, OPEN, payloads, key, lambda part: self._inner.open_many(part, key)
        )
