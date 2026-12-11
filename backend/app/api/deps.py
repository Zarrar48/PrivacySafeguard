from dataclasses import dataclass
from datetime import timedelta
from typing import Annotated

from fastapi import Depends, Request

from app.api.rate_limit import SlidingWindowLimiter
from app.core.config import Settings
from app.domain.ports import Clock, EntityDetector, IdGenerator
from app.infrastructure.auth import ScryptPasswordHasher, WebAuthnVerifier
from app.infrastructure.crypto import CipherWorkers, build_ciphers
from app.infrastructure.detection import HybridEntityDetector, PresidioValueAnalyzer
from app.infrastructure.parsers import TabularReader, TabularWriter
from app.infrastructure.storage import (
    LocalFileRepository,
    LocalJobRepository,
    SqliteCredentialStore,
    SqliteHistoryRepository,
    StorageLayout,
    VaultDatabase,
)
from app.infrastructure.system import SystemClock, UuidGenerator
from app.services.analysis import AnalyzeService, ProtectPreviewService
from app.services.cleanup import CleanupService
from app.services.decryption import DecryptService
from app.services.encryption import ProcessEncryptService
from app.services.history import HistoryService
from app.services.jobs import JobService
from app.services.loader import DatasetLoader
from app.services.upload import UploadService
from app.services.vault import VaultService
from app.services.workflow import ProtectionWorkflow

BEARER_PREFIX = "bearer "
MAX_TOKEN_LENGTH = 128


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
    vault: VaultService
    history: HistoryService
    cleanup: CleanupService
    limiter: SlidingWindowLimiter
    cipher_workers: CipherWorkers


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
    cipher_workers = CipherWorkers(settings.crypto_workers)
    ciphers = build_ciphers(cipher_workers)
    files = LocalFileRepository(layout)
    jobs = LocalJobRepository(layout)
    database = VaultDatabase(layout.vault)
    database.ensure()
    history = SqliteHistoryRepository(database)
    vault = VaultService(
        SqliteCredentialStore(database),
        WebAuthnVerifier(settings.webauthn_rp_id, settings.webauthn_origins),
        ScryptPasswordHasher(),
        clock,
        timedelta(minutes=settings.unlock_minutes),
    )
    history_service = HistoryService(history, vault)
    workflow = ProtectionWorkflow(DatasetLoader(reader, files, clock), detector)
    return Container(
        settings=settings,
        clock=clock,
        detector=detector,
        uploads=UploadService(reader, files, clock, ids, settings),
        analysis=AnalyzeService(workflow),
        protect_preview=ProtectPreviewService(workflow, ciphers),
        process=ProcessEncryptService(
            workflow,
            writer=writer,
            ciphers=ciphers,
            files=files,
            jobs=jobs,
            history=history,
            clock=clock,
            ids=ids,
            settings=settings,
        ),
        decryption=DecryptService(
            reader,
            writer,
            ciphers,
            files=files,
            jobs=jobs,
            history=history_service,
            clock=clock,
            ids=ids,
            settings=settings,
        ),
        jobs=JobService(files, jobs, history, clock, keep_keys=not settings.hosted),
        vault=vault,
        history=history_service,
        cleanup=CleanupService(files, jobs, clock, history if settings.hosted else None),
        limiter=SlidingWindowLimiter(
            settings.rate_limit_per_minute, now=lambda: clock.now().timestamp()
        ),
        cipher_workers=cipher_workers,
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


def get_vault_service(container: ContainerDep) -> VaultService:
    return container.vault


def get_history_service(container: ContainerDep) -> HistoryService:
    return container.history


def get_vault_token(request: Request) -> str | None:
    header = request.headers.get("authorization", "")
    if not header.lower().startswith(BEARER_PREFIX):
        return None
    token = header[len(BEARER_PREFIX) :].strip()
    return token if 0 < len(token) <= MAX_TOKEN_LENGTH else None


UploadServiceDep = Annotated[UploadService, Depends(get_upload_service)]
AnalyzeServiceDep = Annotated[AnalyzeService, Depends(get_analyze_service)]
ProtectPreviewServiceDep = Annotated[ProtectPreviewService, Depends(get_protect_preview_service)]
ProcessEncryptServiceDep = Annotated[ProcessEncryptService, Depends(get_process_service)]
DecryptServiceDep = Annotated[DecryptService, Depends(get_decrypt_service)]
JobServiceDep = Annotated[JobService, Depends(get_job_service)]
VaultServiceDep = Annotated[VaultService, Depends(get_vault_service)]
HistoryServiceDep = Annotated[HistoryService, Depends(get_history_service)]
VaultTokenDep = Annotated[str | None, Depends(get_vault_token)]
