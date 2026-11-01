from fastapi import UploadFile

from app.domain.errors import FileTooLarge

CHUNK_SIZE = 64 * 1024


async def read_limited(upload: UploadFile, limit: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while chunk := await upload.read(CHUNK_SIZE):
        total += len(chunk)
        if total > limit:
            raise FileTooLarge
        chunks.append(chunk)
    return b"".join(chunks)
