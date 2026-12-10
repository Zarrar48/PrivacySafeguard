from fastapi import APIRouter

from app.api.v1.routes import decrypt, files, history, jobs, vault
from app.api.v1.schemas.errors import ERROR_RESPONSES

api_router = APIRouter(prefix="/api/v1", responses=ERROR_RESPONSES)
api_router.include_router(files.router)
api_router.include_router(jobs.router)
api_router.include_router(decrypt.router)
api_router.include_router(vault.router)
api_router.include_router(history.router)
