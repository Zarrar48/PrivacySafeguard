from typing import Annotated

from fastapi import APIRouter, Body, Depends, File, Form, Query, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.api.deps import (
    AnalyzeServiceDep,
    ContainerDep,
    ProcessEncryptServiceDep,
    ProtectPreviewServiceDep,
    UploadServiceDep,
)
from app.api.rate_limit import enforce_rate_limit
from app.api.uploads import read_limited
from app.api.v1.mappers import (
    analysis_to_out,
    overrides_from,
    preview_to_summary,
    process_to_out,
    protect_preview_to_out,
    protection_request_from,
)
from app.api.v1.schemas.analysis import AnalyzeIn, AnalyzeOut, ProtectIn, ProtectPreviewOut
from app.api.v1.schemas.files import FileSummaryOut
from app.api.v1.schemas.jobs import ProcessEncryptOut

router = APIRouter(prefix="/files", tags=["files"])

PREVIEW_LIMIT_MAX = 200
EMPTY_ANALYZE = AnalyzeIn()
EMPTY_PROTECT = ProtectIn()


@router.post(
    "/upload",
    status_code=status.HTTP_201_CREATED,
    summary="Upload and inspect a CSV or Excel file",
    dependencies=[Depends(enforce_rate_limit)],
)
async def upload_file(
    container: ContainerDep,
    service: UploadServiceDep,
    file: Annotated[UploadFile, File()],
    sheet: Annotated[str | None, Form()] = None,
) -> FileSummaryOut:
    data = await read_limited(file, container.settings.max_upload_bytes)
    result = await run_in_threadpool(service.upload, file.filename or "", data, sheet)
    return preview_to_summary(result)


@router.get(
    "/{file_id}/preview",
    summary="Preview a file or another sheet",
    dependencies=[Depends(enforce_rate_limit)],
)
async def preview_file(
    file_id: str,
    service: UploadServiceDep,
    sheet: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=PREVIEW_LIMIT_MAX)] = 20,
) -> FileSummaryOut:
    result = await run_in_threadpool(service.preview, file_id, sheet, limit)
    return preview_to_summary(result)


@router.post(
    "/{file_id}/analyze",
    summary="Detect sensitive data and score the risk",
    dependencies=[Depends(enforce_rate_limit)],
)
async def analyze_file(
    file_id: str,
    service: AnalyzeServiceDep,
    body: Annotated[AnalyzeIn, Body()] = EMPTY_ANALYZE,
) -> AnalyzeOut:
    result = await run_in_threadpool(service.analyze, file_id, body.sheet, overrides_from(body))
    return analysis_to_out(result)


@router.post(
    "/{file_id}/protect-preview",
    summary="Preview protected rows and the projected risk",
    dependencies=[Depends(enforce_rate_limit)],
)
async def protect_preview(
    file_id: str,
    service: ProtectPreviewServiceDep,
    body: Annotated[ProtectIn, Body()] = EMPTY_PROTECT,
) -> ProtectPreviewOut:
    result = await run_in_threadpool(service.preview, file_id, protection_request_from(body))
    return protect_preview_to_out(result)


@router.post(
    "/{file_id}/process-encrypt",
    summary="Detect, protect and encrypt a file",
    dependencies=[Depends(enforce_rate_limit)],
)
async def process_encrypt(
    file_id: str,
    service: ProcessEncryptServiceDep,
    body: Annotated[ProtectIn, Body()] = EMPTY_PROTECT,
) -> ProcessEncryptOut:
    result = await run_in_threadpool(service.process, file_id, protection_request_from(body))
    return process_to_out(result)


@router.delete(
    "/{file_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete an uploaded file now"
)
async def delete_file(file_id: str, service: UploadServiceDep) -> Response:
    await run_in_threadpool(service.delete, file_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
