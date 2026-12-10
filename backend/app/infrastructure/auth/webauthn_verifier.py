import json
from collections.abc import Mapping, Sequence

from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorAttachment,
    AuthenticatorSelectionCriteria,
    AuthenticatorTransport,
    PublicKeyCredentialDescriptor,
    PublicKeyCredentialHint,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from app.domain.entities import Passkey, VerifiedCredential
from app.domain.errors import UnlockFailed

RP_NAME = "PrivacyGuard"
USER_NAME = "privacyguard-owner"
USER_DISPLAY_NAME = "PrivacyGuard owner"
TIMEOUT_MS = 120_000
KNOWN_TRANSPORTS = frozenset(item.value for item in AuthenticatorTransport)


# --- Helpers ---
def _transports(values: Sequence[str]) -> list[AuthenticatorTransport]:
    return [AuthenticatorTransport(value) for value in values if value in KNOWN_TRANSPORTS]


def _reported_transports(credential: Mapping[str, object]) -> tuple[str, ...]:
    response = credential.get("response")
    if not isinstance(response, dict):
        return ()
    reported = response.get("transports")
    if not isinstance(reported, list):
        return ()
    return tuple(str(item) for item in reported if str(item) in KNOWN_TRANSPORTS)


def _as_dict(options: object) -> dict[str, object]:
    decoded = json.loads(options_to_json(options))  # type: ignore[arg-type]
    if not isinstance(decoded, dict):
        raise TypeError
    return decoded


class WebAuthnVerifier:
    def __init__(self, rp_id: str, origins: Sequence[str]) -> None:
        self._rp_id = rp_id
        self._origins = list(origins)

    # --- Registration ---
    def registration_options(
        self, user_handle: bytes, exclude: Sequence[bytes], platform_only: bool
    ) -> tuple[dict[str, object], bytes]:
        options = generate_registration_options(
            rp_id=self._rp_id,
            rp_name=RP_NAME,
            user_id=user_handle,
            user_name=USER_NAME,
            user_display_name=USER_DISPLAY_NAME,
            timeout=TIMEOUT_MS,
            authenticator_selection=AuthenticatorSelectionCriteria(
                authenticator_attachment=AuthenticatorAttachment.PLATFORM
                if platform_only
                else None,
                resident_key=ResidentKeyRequirement.PREFERRED,
                user_verification=UserVerificationRequirement.REQUIRED,
            ),
            exclude_credentials=[PublicKeyCredentialDescriptor(id=item) for item in exclude],
            hints=[PublicKeyCredentialHint.CLIENT_DEVICE] if platform_only else None,
        )
        return _as_dict(options), options.challenge

    def verify_registration(
        self, credential: Mapping[str, object], challenge: bytes
    ) -> VerifiedCredential:
        try:
            verified = verify_registration_response(
                credential=dict(credential),
                expected_challenge=challenge,
                expected_rp_id=self._rp_id,
                expected_origin=self._origins,
                require_user_verification=True,
            )
        except (WebAuthnException, ValueError, KeyError, TypeError):
            raise UnlockFailed from None
        return VerifiedCredential(
            credential_id=verified.credential_id,
            public_key=verified.credential_public_key,
            sign_count=verified.sign_count,
            transports=_reported_transports(credential),
        )

    # --- Authentication ---
    def authentication_options(self, allowed: Sequence[Passkey]) -> tuple[dict[str, object], bytes]:
        options = generate_authentication_options(
            rp_id=self._rp_id,
            timeout=TIMEOUT_MS,
            allow_credentials=[
                PublicKeyCredentialDescriptor(
                    id=item.credential_id, transports=_transports(item.transports) or None
                )
                for item in allowed
            ],
            user_verification=UserVerificationRequirement.REQUIRED,
        )
        return _as_dict(options), options.challenge

    def verify_authentication(
        self, credential: Mapping[str, object], challenge: bytes, passkey: Passkey
    ) -> int:
        try:
            verified = verify_authentication_response(
                credential=dict(credential),
                expected_challenge=challenge,
                expected_rp_id=self._rp_id,
                expected_origin=self._origins,
                credential_public_key=passkey.public_key,
                credential_current_sign_count=passkey.sign_count,
                require_user_verification=True,
            )
        except (WebAuthnException, ValueError, KeyError, TypeError):
            raise UnlockFailed from None
        return verified.new_sign_count
