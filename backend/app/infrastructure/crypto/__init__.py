from app.domain.enums import ProtectionMethod
from app.domain.ports import CellCipher
from app.infrastructure.crypto.classical import MonoalphabeticCipher, VigenereCipher
from app.infrastructure.crypto.fernet_cipher import FernetCellCipher
from app.infrastructure.crypto.parallel import CipherWorkers, ParallelCipher, local_ciphers
from app.infrastructure.crypto.rsa_cipher import RsaCellCipher
from app.infrastructure.crypto.saes import SaesCipher

PARALLEL_METHODS = frozenset({ProtectionMethod.FERNET, ProtectionMethod.RSA})


def build_ciphers(workers: CipherWorkers | None = None) -> dict[ProtectionMethod, CellCipher]:
    ciphers = local_ciphers()
    if workers is None:
        return ciphers
    return {
        method: ParallelCipher(method, cipher, workers) if method in PARALLEL_METHODS else cipher
        for method, cipher in ciphers.items()
    }


__all__ = [
    "CipherWorkers",
    "FernetCellCipher",
    "MonoalphabeticCipher",
    "RsaCellCipher",
    "SaesCipher",
    "VigenereCipher",
    "build_ciphers",
]
