from cryptography.fernet import Fernet, InvalidToken

from app.domain.errors import DecryptionFailed


class FernetCipher:
    def generate_key(self) -> bytes:
        return Fernet.generate_key()

    def encrypt(self, plaintext: bytes, key: bytes) -> bytes:
        return Fernet(key).encrypt(plaintext)

    def decrypt(self, token: bytes, key: bytes) -> bytes:
        try:
            return Fernet(key).decrypt(token)
        except (InvalidToken, ValueError, TypeError):
            raise DecryptionFailed from None
