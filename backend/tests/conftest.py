import os
import socket
import tempfile
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

_SESSION_STORAGE = tempfile.mkdtemp(prefix="privacyguard-tests-")
os.environ["PG_STORAGE_DIR"] = _SESSION_STORAGE
os.environ["PG_ENV"] = "test"

from fastapi.testclient import TestClient  # noqa: E402

from app.api.deps import build_container  # noqa: E402
from app.core.config import Settings  # noqa: E402
from app.infrastructure.detection import HybridEntityDetector, PresidioValueAnalyzer  # noqa: E402
from app.main import create_app  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_DIR = REPO_ROOT / "sample_data"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "testserver", "0.0.0.0"}  # noqa: S104


# --- Network tripwire ---
@pytest.fixture(scope="session", autouse=True)
def forbid_outbound_lookups() -> Iterator[list[str]]:
    original = socket.getaddrinfo
    attempts: list[str] = []

    def guarded(host: object, *args: object, **kwargs: object) -> object:
        if str(host) not in LOCAL_HOSTS:
            attempts.append(str(host))
        return original(host, *args, **kwargs)  # type: ignore[arg-type]

    socket.getaddrinfo = guarded  # type: ignore[assignment]
    try:
        yield attempts
    finally:
        socket.getaddrinfo = original
    assert attempts == [], "outbound name lookups were attempted"


@pytest.fixture
def lookup_attempts(forbid_outbound_lookups: list[str]) -> list[str]:
    return forbid_outbound_lookups


# --- Async ---
@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


# --- Time ---
class FakeClock:
    def __init__(self) -> None:
        self.current = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)

    def now(self) -> datetime:
        return self.current

    def advance(self, **delta: int) -> None:
        self.current += timedelta(**delta)


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


# --- Application ---
@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(_env_file=None, storage_dir=tmp_path / "storage")  # type: ignore[call-arg]


@pytest.fixture
def client(
    settings: Settings, clock: FakeClock, detector: HybridEntityDetector
) -> Iterator[TestClient]:
    container = build_container(settings, clock=clock, detector=detector)
    with TestClient(create_app(settings, container)) as test_client:
        yield test_client


# --- Detection ---
@pytest.fixture(scope="session")
def presidio_analyzer() -> PresidioValueAnalyzer:
    analyzer = PresidioValueAnalyzer("en_core_web_sm")
    analyzer.warm_up()
    return analyzer


@pytest.fixture(scope="session")
def detector(presidio_analyzer: PresidioValueAnalyzer) -> HybridEntityDetector:
    return HybridEntityDetector(presidio_analyzer, 1000)


# --- Sample data ---
@pytest.fixture(scope="session")
def sample_csv_bytes() -> bytes:
    return (SAMPLE_DIR / "sample.csv").read_bytes()


@pytest.fixture(scope="session")
def sample_xlsx_bytes() -> bytes:
    return (SAMPLE_DIR / "sample.xlsx").read_bytes()
