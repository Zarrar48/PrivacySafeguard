from typing import Any

from pydantic import BaseModel


class ErrorBody(BaseModel):
    code: str
    message: str
    request_id: str


class ErrorEnvelope(BaseModel):
    error: ErrorBody


ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    400: {"model": ErrorEnvelope, "description": "Decryption failed (always the same message)"},
    401: {"model": ErrorEnvelope, "description": "History is locked or verification failed"},
    404: {"model": ErrorEnvelope, "description": "File, job, entry or saved key not found"},
    409: {"model": ErrorEnvelope, "description": "Device unlock is not set up yet"},
    410: {"model": ErrorEnvelope, "description": "Expired"},
    413: {"model": ErrorEnvelope, "description": "File too large"},
    415: {"model": ErrorEnvelope, "description": "Unsupported file type"},
    422: {"model": ErrorEnvelope, "description": "Invalid file or request"},
    429: {"model": ErrorEnvelope, "description": "Rate limited"},
}
