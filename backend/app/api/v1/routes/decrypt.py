from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.api.deps import ContainerDep, DecryptServiceDep, VaultTokenDep
from app.api.rate_limit import enforce_rate_limit
from app.api.uploads import read_limited
from app.api.v1.mappers import decrypt_to_out
from app.api.v1.schemas.jobs import DecryptOut
from app.domain.errors import DecryptionFailed, FileTooLarge

router = APIRouter(tags=["decrypt"])

MAX_KEY_BYTES = 1_048_576


async def read_key(key_file: UploadFile | None, key_text: str | None) -> bytes | None:
    if key_file is not None:
        try:
            return await read_limited(key_file, MAX_KEY_BYTES)
        except FileTooLarge:
            raise DecryptionFailed from None
    if key_text:
        encoded = key_text.encode("utf-8")
        if len(encoded) > MAX_KEY_BYTES:
            raise DecryptionFailed
        return encoded
    return None


@router.post(
    "/decrypt",
    summary="Decrypt the encrypted cells of a CSV, text or Excel file",
    dependencies=[Depends(enforce_rate_limit)],
)
async def decrypt(
    container: ContainerDep,
    service: DecryptServiceDep,
    token: VaultTokenDep,
    file: Annotated[UploadFile, File()],
    key_file: Annotated[UploadFile | None, File()] = None,
    key: Annotated[str | None, Form()] = None,
    use_saved_key: Annotated[bool, Form()] = False,
) -> DecryptOut:
    data = await read_limited(file, container.settings.max_decrypt_bytes)
    key_bytes = await read_key(key_file, key)
    result = await run_in_threadpool(
        lambda: service.decrypt(
            file.filename or "",
            data,
            key_bytes,
            token=token,
            use_saved_key=use_saved_key and key_bytes is None,
        )
    )
    return decrypt_to_out(result)
