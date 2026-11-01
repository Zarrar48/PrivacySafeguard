from fastapi import APIRouter

from app.api.v1.routes import decrypt, files, jobs

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(files.router)
api_router.include_router(jobs.router)
api_router.include_router(decrypt.router)
