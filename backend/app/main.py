from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.api import health
from app.api.deps import Container, build_container
from app.api.docs import mount_docs
from app.api.error_handlers import register_error_handlers
from app.api.middleware import BodySizeLimitMiddleware, RequestContextMiddleware
from app.api.v1.router import build_api_router
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.infrastructure.scheduling import PeriodicSweeper

MULTIPART_OVERHEAD_BYTES = 1024 * 1024
DESCRIPTION = (
    "Local-first API that detects sensitive data in CSV, text and Excel files and encrypts or "
    "masks the columns you choose, keeping the file's format. "
    "Nothing leaves your machine."
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    container: Container = app.state.container
    sweeper = PeriodicSweeper(container.cleanup.sweep)
    await sweeper.start()
    try:
        yield
    finally:
        await sweeper.stop()
        container.cipher_workers.close()


def create_app(settings: Settings | None = None, container: Container | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    app = FastAPI(
        title="PrivacyGuard API",
        version=__version__,
        description=DESCRIPTION,
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
    )
    app.state.container = container or build_container(settings)
    app.add_middleware(
        BodySizeLimitMiddleware,
        limit=max(settings.max_upload_bytes, settings.max_decrypt_bytes) + MULTIPART_OVERHEAD_BYTES,
    )
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        expose_headers=["Content-Disposition", "X-Request-ID"],
    )
    register_error_handlers(app)
    app.include_router(health.router)
    mount_docs(app)
    app.include_router(build_api_router(settings.hosted))
    return app


app = create_app()
