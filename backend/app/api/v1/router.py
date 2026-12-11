from fastapi import APIRouter

from app.api.v1.routes import decrypt, files, history, jobs, vault
from app.api.v1.schemas.errors import ERROR_RESPONSES


# A hosted server keeps no key history: each browser keeps its own.
def build_api_router(hosted: bool) -> APIRouter:
    router = APIRouter(prefix="/api/v1", responses=ERROR_RESPONSES)
    router.include_router(files.router)
    router.include_router(jobs.router)
    router.include_router(decrypt.router)
    if not hosted:
        router.include_router(vault.router)
        router.include_router(history.router)
    return router
