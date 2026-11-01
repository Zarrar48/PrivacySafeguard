from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request

from app.core.config import Settings
from app.domain.ports import Clock, IdGenerator
from app.infrastructure.parsers import TabularReader
from app.infrastructure.storage import (
    LocalFileRepository,
    StorageLayout,
)
from app.infrastructure.system import SystemClock, UuidGenerator
from app.services.upload import UploadService


# --- Container ---
@dataclass(frozen=True)
class Container:
    settings: Settings
    clock: Clock
    uploads: UploadService


def build_container(
    settings: Settings,
    clock: Clock | None = None,
    ids: IdGenerator | None = None,
) -> Container:
    layout = StorageLayout(settings.storage_dir)
    layout.ensure()
    clock = clock or SystemClock()
    ids = ids or UuidGenerator()
    reader = TabularReader(settings.max_rows, settings.max_columns)
    files = LocalFileRepository(layout)
    return Container(
        settings=settings,
        clock=clock,
        uploads=UploadService(reader, files, clock, ids, settings),
    )


# --- Dependencies ---
def get_container(request: Request) -> Container:
    container: Container = request.app.state.container
    return container


ContainerDep = Annotated[Container, Depends(get_container)]


def get_upload_service(container: ContainerDep) -> UploadService:
    return container.uploads


UploadServiceDep = Annotated[UploadService, Depends(get_upload_service)]
