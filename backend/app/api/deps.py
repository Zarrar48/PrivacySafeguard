from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request

from app.api.rate_limit import SlidingWindowLimiter
from app.core.config import Settings
from app.domain.ports import Clock, EntityDetector, IdGenerator
from app.infrastructure.crypto import FernetCipher
from app.infrastructure.detection import HybridEntityDetector, PresidioValueAnalyzer
from app.infrastructure.parsers import TabularReader, TabularWriter
from app.infrastructure.storage import (
    LocalFileRepository,
    LocalJobRepository,
    LocalKeyRepository,
    StorageLayout,
)
from app.infrastructure.system import SystemClock, UuidGenerator
from app.services.analysis import AnalyzeService, ProtectPreviewService
from app.services.cleanup import CleanupService
from app.services.decryption import DecryptService
from app.services.encryption import ProcessEncryptService
from app.services.jobs import JobService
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
    process: ProcessEncryptService
    decryption: DecryptService
    jobs: JobService
    cleanup: CleanupService
    limiter: SlidingWindowLimiter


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
    writer = TabularWriter()
    cipher = FernetCipher()
    files = LocalFileRepository(layout)
    jobs = LocalJobRepository(layout)
    keys = LocalKeyRepository(layout)
    workflow = ProtectionWorkflow(DatasetLoader(reader, files, clock), detector)
    return Container(
        settings=settings,
        clock=clock,
        detector=detector,
        uploads=UploadService(reader, files, clock, ids, settings),
        analysis=AnalyzeService(workflow),
        protect_preview=ProtectPreviewService(workflow),
        process=ProcessEncryptService(
            workflow,
            writer=writer,
            cipher=cipher,
            files=files,
            jobs=jobs,
            keys=keys,
            clock=clock,
            ids=ids,
            settings=settings,
        ),
        decryption=DecryptService(reader, cipher, files, jobs, clock, ids, settings),
        jobs=JobService(files, jobs, keys, clock, settings),
        cleanup=CleanupService(files, jobs, keys, clock),
        limiter=SlidingWindowLimiter(
            settings.rate_limit_per_minute, now=lambda: clock.now().timestamp()
        ),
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


def get_process_service(container: ContainerDep) -> ProcessEncryptService:
    return container.process


def get_decrypt_service(container: ContainerDep) -> DecryptService:
    return container.decryption


def get_job_service(container: ContainerDep) -> JobService:
    return container.jobs


UploadServiceDep = Annotated[UploadService, Depends(get_upload_service)]
AnalyzeServiceDep = Annotated[AnalyzeService, Depends(get_analyze_service)]
ProtectPreviewServiceDep = Annotated[ProtectPreviewService, Depends(get_protect_preview_service)]
ProcessEncryptServiceDep = Annotated[ProcessEncryptService, Depends(get_process_service)]
DecryptServiceDep = Annotated[DecryptService, Depends(get_decrypt_service)]
JobServiceDep = Annotated[JobService, Depends(get_job_service)]
