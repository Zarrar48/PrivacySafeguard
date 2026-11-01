from fastapi import APIRouter, Response, status
from fastapi.concurrency import run_in_threadpool

from app.api.deps import JobServiceDep
from app.api.responses import download_response
from app.api.v1.mappers import job_to_out
from app.api.v1.schemas.jobs import JobOut

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("/{job_id}", summary="Job status, risk and expiry")
async def get_job(job_id: str, service: JobServiceDep) -> JobOut:
    return job_to_out(await run_in_threadpool(service.get, job_id))


@router.get("/{job_id}/encrypted", summary="Download the .pguard file")
async def download_encrypted(job_id: str, service: JobServiceDep) -> Response:
    return download_response(await run_in_threadpool(service.encrypted, job_id))


@router.get("/{job_id}/key", summary="Download the .key file")
async def download_key(job_id: str, service: JobServiceDep) -> Response:
    return download_response(await run_in_threadpool(service.key, job_id))


@router.get("/{job_id}/audit", summary="Download the audit report")
async def download_audit(job_id: str, service: JobServiceDep) -> Response:
    return download_response(await run_in_threadpool(service.audit, job_id))


@router.get("/{job_id}/decrypted", summary="Download the decrypted dataset once")
async def download_decrypted(job_id: str, service: JobServiceDep) -> Response:
    return download_response(await run_in_threadpool(service.decrypted, job_id))


@router.delete(
    "/{job_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Purge a job and its key now"
)
async def purge_job(job_id: str, service: JobServiceDep) -> Response:
    await run_in_threadpool(service.purge, job_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
