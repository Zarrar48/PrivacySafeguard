from fastapi import APIRouter, Depends, Response, status
from fastapi.concurrency import run_in_threadpool

from app.api.deps import HistoryServiceDep, VaultTokenDep
from app.api.rate_limit import enforce_rate_limit
from app.api.responses import download_response
from app.api.v1.mappers import history_out
from app.api.v1.schemas.vault import HistoryOut

router = APIRouter(prefix="/history", tags=["history"], dependencies=[Depends(enforce_rate_limit)])


@router.get("", summary="Every encryption, newest first (unlock first)")
async def list_history(service: HistoryServiceDep, token: VaultTokenDep) -> HistoryOut:
    return history_out(await run_in_threadpool(service.entries, token))


@router.get("/{entry_id}/key", summary="Download a saved key again (unlock first)")
async def download_saved_key(
    entry_id: str, service: HistoryServiceDep, token: VaultTokenDep
) -> Response:
    return download_response(await run_in_threadpool(service.key, token, entry_id))


@router.delete(
    "/{entry_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Forget an entry and its key (unlock first)",
)
async def delete_history_entry(
    entry_id: str, service: HistoryServiceDep, token: VaultTokenDep
) -> Response:
    await run_in_threadpool(service.delete, token, entry_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
