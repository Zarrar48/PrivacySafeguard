from typing import Annotated

from fastapi import APIRouter, Body, Depends, Response, status
from fastapi.concurrency import run_in_threadpool

from app.api.deps import VaultServiceDep, VaultTokenDep
from app.api.rate_limit import enforce_rate_limit
from app.api.v1.mappers import ceremony_out, unlock_out, vault_status_out
from app.api.v1.schemas.vault import (
    CeremonyOut,
    PasskeyIn,
    PasskeyOptionsIn,
    PasswordIn,
    UnlockIn,
    UnlockOut,
    VaultStatusOut,
)

router = APIRouter(prefix="/vault", tags=["unlock"], dependencies=[Depends(enforce_rate_limit)])

DEFAULT_PASSKEY_OPTIONS = PasskeyOptionsIn()


@router.get("", summary="Whether device unlock is set up and this session is unlocked")
async def vault_status(service: VaultServiceDep, token: VaultTokenDep) -> VaultStatusOut:
    return vault_status_out(await run_in_threadpool(service.status, token))


@router.post("/passkeys/options", summary="Start adding this device's lock (PIN, fingerprint)")
async def passkey_options(
    service: VaultServiceDep,
    token: VaultTokenDep,
    body: Annotated[PasskeyOptionsIn, Body()] = DEFAULT_PASSKEY_OPTIONS,
) -> CeremonyOut:
    ceremony = await run_in_threadpool(service.begin_registration, token, body.platform_only)
    return ceremony_out(ceremony)


@router.post("/passkeys", summary="Finish adding this device's lock")
async def add_passkey(
    service: VaultServiceDep, token: VaultTokenDep, body: Annotated[PasskeyIn, Body()]
) -> UnlockOut:
    grant = await run_in_threadpool(
        service.finish_registration, token, body.challenge_id, body.credential, body.label
    )
    return unlock_out(grant)


@router.post("/unlock/options", summary="Start unlocking with this device's lock")
async def unlock_options(service: VaultServiceDep) -> CeremonyOut:
    return ceremony_out(await run_in_threadpool(service.begin_unlock))


@router.post("/unlock", summary="Finish unlocking with this device's lock")
async def unlock(service: VaultServiceDep, body: Annotated[UnlockIn, Body()]) -> UnlockOut:
    grant = await run_in_threadpool(service.finish_unlock, body.challenge_id, body.credential)
    return unlock_out(grant)


@router.post("/password", summary="Set or change the fallback password")
async def set_password(
    service: VaultServiceDep, token: VaultTokenDep, body: Annotated[PasswordIn, Body()]
) -> UnlockOut:
    return unlock_out(await run_in_threadpool(service.set_password, token, body.password))


@router.post("/unlock/password", summary="Unlock with the fallback password")
async def unlock_with_password(
    service: VaultServiceDep, body: Annotated[PasswordIn, Body()]
) -> UnlockOut:
    return unlock_out(await run_in_threadpool(service.unlock_with_password, body.password))


@router.post("/lock", status_code=status.HTTP_204_NO_CONTENT, summary="Lock the history now")
async def lock(service: VaultServiceDep, token: VaultTokenDep) -> Response:
    await run_in_threadpool(service.lock, token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
