import os
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_CRYPTO_WORKERS = 4


def default_crypto_workers() -> int:
    return min(DEFAULT_CRYPTO_WORKERS, os.cpu_count() or 1)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="PG_",
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    env: str = "development"
    hosted: bool = False
    host: str = "127.0.0.1"
    port: int = Field(8000, ge=1, le=65535)
    storage_dir: Path = Path("../storage")
    max_upload_mb: int = Field(200, ge=1, le=2048)
    max_decrypt_mb: int = Field(1024, ge=1, le=8192)
    max_rows: int = Field(2_000_000, ge=1)
    max_columns: int = Field(200, ge=1)
    detection_sample_size: int = Field(1000, ge=10)
    crypto_workers: int = Field(default_factory=default_crypto_workers, ge=0, le=64)
    file_ttl_minutes: int = Field(120, ge=1)
    unlock_minutes: int = Field(10, ge=1, le=120)
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]
    webauthn_rp_id: str = "localhost"
    webauthn_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://localhost:4173",
        "http://localhost:8080",
    ]
    rate_limit_per_minute: int = Field(60, ge=1)
    log_level: str = "INFO"
    spacy_model: str = "en_core_web_sm"

    @field_validator("cors_origins", "webauthn_origins", mode="before")
    @classmethod
    def split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator("storage_dir")
    @classmethod
    def resolve_storage(cls, value: Path) -> Path:
        return value if value.is_absolute() else (BACKEND_DIR / value).resolve()

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def max_decrypt_bytes(self) -> int:
        return self.max_decrypt_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
