from typing import Annotated

from fastapi import APIRouter, File, Form, Query, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.api.deps import ContainerDep, UploadServiceDep
from app.api.uploads import read_limited
from app.api.v1.mappers import preview_to_summary
from app.api.v1.schemas.files import FileSummaryOut

router = APIRouter(prefix="/files", tags=["files"])

PREVIEW_LIMIT_MAX = 200


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_file(
    container: ContainerDep,
    service: UploadServiceDep,
    file: Annotated[UploadFile, File()],
    sheet: Annotated[str | None, Form()] = None,
) -> FileSummaryOut:
    data = await read_limited(file, container.settings.max_upload_bytes)
    result = await run_in_threadpool(service.upload, file.filename or "", data, sheet)
    return preview_to_summary(result)


@router.get("/{file_id}/preview")
async def preview_file(
    file_id: str,
    service: UploadServiceDep,
    sheet: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=PREVIEW_LIMIT_MAX)] = 20,
) -> FileSummaryOut:
    result = await run_in_threadpool(service.preview, file_id, sheet, limit)
    return preview_to_summary(result)


@router.delete("/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_file(file_id: str, service: UploadServiceDep) -> Response:
    await run_in_threadpool(service.delete, file_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
