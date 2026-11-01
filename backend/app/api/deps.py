from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request

from app.core.config import Settings
from app.domain.ports import Clock, EntityDetector, IdGenerator
from app.infrastructure.detection import HybridEntityDetector, PresidioValueAnalyzer
from app.infrastructure.parsers import TabularReader
from app.infrastructure.storage import (
    LocalFileRepository,
    StorageLayout,
)
from app.infrastructure.system import SystemClock, UuidGenerator
from app.services.analysis import AnalyzeService, ProtectPreviewService
from app.services.loader import DatasetLoader
from app.services.upload import UploadService
from app.services.workflow import ProtectionWorkflow


# --- Container ---
@dataclass(frozen=True)
class Container:
    settings: Settings
    clock: Clock
    detector: EntityDetector
    uploads: UploadService
    analysis: AnalyzeService
    protect_preview: ProtectPreviewService


def build_detector(settings: Settings) -> EntityDetector:
    analyzer = PresidioValueAnalyzer(settings.spacy_model)
    return HybridEntityDetector(analyzer, settings.detection_sample_size)


def build_container(
    settings: Settings,
    clock: Clock | None = None,
    ids: IdGenerator | None = None,
    detector: EntityDetector | None = None,
) -> Container:
    layout = StorageLayout(settings.storage_dir)
    layout.ensure()
    clock = clock or SystemClock()
    ids = ids or UuidGenerator()
    detector = detector or build_detector(settings)
    reader = TabularReader(settings.max_rows, settings.max_columns)
    files = LocalFileRepository(layout)
    loader = DatasetLoader(reader, files, clock)
    workflow = ProtectionWorkflow(loader, detector)
    return Container(
        settings=settings,
        clock=clock,
        detector=detector,
        uploads=UploadService(reader, files, clock, ids, settings),
        analysis=AnalyzeService(workflow),
        protect_preview=ProtectPreviewService(workflow),
    )


# --- Dependencies ---
def get_container(request: Request) -> Container:
    container: Container = request.app.state.container
    return container


ContainerDep = Annotated[Container, Depends(get_container)]


def get_upload_service(container: ContainerDep) -> UploadService:
    return container.uploads


def get_analyze_service(container: ContainerDep) -> AnalyzeService:
    return container.analysis


def get_protect_preview_service(container: ContainerDep) -> ProtectPreviewService:
    return container.protect_preview


UploadServiceDep = Annotated[UploadService, Depends(get_upload_service)]
AnalyzeServiceDep = Annotated[AnalyzeService, Depends(get_analyze_service)]
ProtectPreviewServiceDep = Annotated[ProtectPreviewService, Depends(get_protect_preview_service)]
