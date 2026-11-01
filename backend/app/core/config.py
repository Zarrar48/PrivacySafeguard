from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="PG_",
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    env: str = "development"
    host: str = "127.0.0.1"
    port: int = Field(8000, ge=1, le=65535)
    storage_dir: Path = Path("../storage")
    max_upload_mb: int = Field(10, ge=1, le=200)
    max_rows: int = Field(100_000, ge=1)
    max_columns: int = Field(200, ge=1)
    detection_sample_size: int = Field(1000, ge=10)
    file_ttl_minutes: int = Field(120, ge=1)
    key_ttl_minutes: int = Field(60, ge=1)
    key_delete_after_download: bool = False
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:5173"]
    rate_limit_per_minute: int = Field(60, ge=1)
    log_level: str = "INFO"
    spacy_model: str = "en_core_web_sm"

    @field_validator("cors_origins", mode="before")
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


@lru_cache
def get_settings() -> Settings:
    return Settings()
