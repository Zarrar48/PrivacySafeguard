import base64
import binascii
import hashlib
import secrets
import threading
from collections import deque
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta

from app.domain.entities import Passkey
from app.domain.errors import (
    RateLimited,
    UnlockFailed,
    UnlockNotSetUp,
    VaultLocked,
    WeakPassword,
)
from app.domain.ports import Clock, CredentialStore, PasskeyVerifier, PasswordHasher

CHALLENGE_TTL = timedelta(minutes=3)
MAX_PENDING_CHALLENGES = 32
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128
MAX_LABEL_LENGTH = 60
DEFAULT_LABEL = "This device"
MAX_FAILURES = 5
FAILURE_WINDOW = timedelta(minutes=5)
REGISTER = "register"
UNLOCK = "unlock"


@dataclass(frozen=True, slots=True)
class VaultStatus:
    configured: bool
    passkeys: int
    password: bool
    unlocked: bool
    expires_at: datetime | None


@dataclass(frozen=True, slots=True)
class CeremonyOptions:
    challenge_id: str
    options: dict[str, object]


@dataclass(frozen=True, slots=True)
class UnlockGrant:
    token: str
    expires_at: datetime


@dataclass(frozen=True, slots=True)
class _Challenge:
    purpose: str
    value: bytes
    expires_at: datetime


# --- Helpers ---
def _digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _credential_id(credential: Mapping[str, object]) -> bytes:
    raw = credential.get("rawId", credential.get("id"))
    if not isinstance(raw, str) or not raw:
        raise UnlockFailed
    try:
        return base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))
    except (binascii.Error, ValueError):
        raise UnlockFailed from None


def _label(raw: str | None) -> str:
    text = " ".join((raw or "").split())[:MAX_LABEL_LENGTH]
    return text if text and text.isprintable() else DEFAULT_LABEL


class VaultService:
    def __init__(
        self,
        credentials: CredentialStore,
        verifier: PasskeyVerifier,
        hasher: PasswordHasher,
        clock: Clock,
        session_ttl: timedelta,
    ) -> None:
        self._credentials = credentials
        self._verifier = verifier
        self._hasher = hasher
        self._clock = clock
        self._session_ttl = session_ttl
        self._lock = threading.Lock()
        self._challenges: dict[str, _Challenge] = {}
        self._sessions: dict[str, datetime] = {}
        self._failures: deque[datetime] = deque()

    # --- Status ---
    def status(self, token: str | None) -> VaultStatus:
        passkeys = len(self._credentials.list_passkeys())
        password = self._credentials.password_hash() is not None
        expires_at = self._session_expiry(token)
        return VaultStatus(
            configured=passkeys > 0 or password,
            passkeys=passkeys,
            password=password,
            unlocked=expires_at is not None,
            expires_at=expires_at,
        )

    # --- Sessions ---
    def require(self, token: str | None) -> None:
        if self._session_expiry(token) is None:
            raise VaultLocked

    def lock(self, token: str | None) -> None:
        if token:
            with self._lock:
                self._sessions.pop(_digest(token), None)

    def _session_expiry(self, token: str | None) -> datetime | None:
        if not token:
            return None
        now = self._clock.now()
        with self._lock:
            key = _digest(token)
            expires_at = self._sessions.get(key)
            if expires_at is None:
                return None
            if now >= expires_at:
                del self._sessions[key]
                return None
            return expires_at

    def _grant(self) -> UnlockGrant:
        token = secrets.token_urlsafe(32)
        expires_at = self._clock.now() + self._session_ttl
        with self._lock:
            self._sessions[_digest(token)] = expires_at
        return UnlockGrant(token, expires_at)

    def _guard_setup(self, token: str | None) -> None:
        if self.status(None).configured:
            self.require(token)

    # --- Challenges ---
    def _issue(self, purpose: str, options: dict[str, object], value: bytes) -> CeremonyOptions:
        now = self._clock.now()
        challenge_id = secrets.token_urlsafe(16)
        with self._lock:
            for stale in [key for key, item in self._challenges.items() if now >= item.expires_at]:
                del self._challenges[stale]
            while len(self._challenges) >= MAX_PENDING_CHALLENGES:
                self._challenges.pop(next(iter(self._challenges)))
            self._challenges[challenge_id] = _Challenge(purpose, value, now + CHALLENGE_TTL)
        return CeremonyOptions(challenge_id, options)

    def _redeem(self, challenge_id: str, purpose: str) -> bytes:
        with self._lock:
            challenge = self._challenges.pop(challenge_id, None)
        if (
            challenge is None
            or challenge.purpose != purpose
            or self._clock.now() >= challenge.expires_at
        ):
            raise UnlockFailed
        return challenge.value

    # --- Passkeys ---
    def begin_registration(self, token: str | None, platform_only: bool) -> CeremonyOptions:
        self._guard_setup(token)
        existing = [item.credential_id for item in self._credentials.list_passkeys()]
        options, challenge = self._verifier.registration_options(
            self._credentials.user_handle(), existing, platform_only
        )
        return self._issue(REGISTER, options, challenge)

    def finish_registration(
        self,
        token: str | None,
        challenge_id: str,
        credential: Mapping[str, object],
        label: str | None,
    ) -> UnlockGrant:
        self._guard_setup(token)
        challenge = self._redeem(challenge_id, REGISTER)
        verified = self._verifier.verify_registration(credential, challenge)
        self._credentials.add_passkey(
            Passkey(
                credential_id=verified.credential_id,
                public_key=verified.public_key,
                sign_count=verified.sign_count,
                transports=verified.transports,
                label=_label(label),
                created_at=self._clock.now(),
            )
        )
        return self._grant()

    def begin_unlock(self) -> CeremonyOptions:
        passkeys = self._credentials.list_passkeys()
        if not passkeys:
            raise UnlockNotSetUp
        options, challenge = self._verifier.authentication_options(passkeys)
        return self._issue(UNLOCK, options, challenge)

    def finish_unlock(self, challenge_id: str, credential: Mapping[str, object]) -> UnlockGrant:
        challenge = self._redeem(challenge_id, UNLOCK)
        credential_id = _credential_id(credential)
        passkey = next(
            (
                item
                for item in self._credentials.list_passkeys()
                if secrets.compare_digest(item.credential_id, credential_id)
            ),
            None,
        )
        if passkey is None:
            raise UnlockFailed
        sign_count = self._verifier.verify_authentication(credential, challenge, passkey)
        self._credentials.record_use(passkey.credential_id, sign_count, self._clock.now())
        return self._grant()

    # --- Password ---
    def set_password(self, token: str | None, password: str) -> UnlockGrant:
        self._guard_setup(token)
        if not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
            raise WeakPassword
        self._credentials.set_password_hash(self._hasher.hash(password))
        return self._grant()

    def unlock_with_password(self, password: str) -> UnlockGrant:
        encoded = self._credentials.password_hash()
        if encoded is None:
            raise UnlockNotSetUp
        self._check_throttle()
        if len(password) > MAX_PASSWORD_LENGTH or not self._hasher.verify(password, encoded):
            self._record_failure()
            raise UnlockFailed
        return self._grant()

    def _check_throttle(self) -> None:
        now = self._clock.now()
        with self._lock:
            while self._failures and now - self._failures[0] >= FAILURE_WINDOW:
                self._failures.popleft()
            if len(self._failures) >= MAX_FAILURES:
                raise RateLimited

    def _record_failure(self) -> None:
        with self._lock:
            self._failures.append(self._clock.now())
