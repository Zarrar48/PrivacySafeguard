import json
import logging
import sys

import pytest
from cryptography.fernet import Fernet

from app.core.logging import REDACTED, JsonFormatter, RedactionFilter, redact, request_id_var


@pytest.mark.parametrize(
    "secret",
    [
        "35202-1234567-1",
        "+92 301 1234567",
        "03011234567",
        "ahmad@example.com",
        Fernet.generate_key().decode(),
        Fernet(Fernet.generate_key()).encrypt(b"x" * 50).decode(),
    ],
)
def test_redaction_removes_sensitive_patterns(secret: str) -> None:
    cleaned = redact(f"processing {secret} now")
    assert secret not in cleaned
    assert REDACTED in cleaned


def test_redaction_keeps_ordinary_text() -> None:
    assert redact("POST /api/v1/files/upload 201 12ms") == "POST /api/v1/files/upload 201 12ms"


def test_filter_and_formatter_emit_json_without_values() -> None:
    record = logging.LogRecord(
        "t", logging.INFO, __file__, 1, "value %s", ("35202-1234567-1",), None
    )
    assert RedactionFilter().filter(record)
    token = request_id_var.set("req-123456")
    try:
        payload = json.loads(JsonFormatter().format(record))
    finally:
        request_id_var.reset(token)
    assert payload["message"] == f"value {REDACTED}"
    assert payload["request_id"] == "req-123456"
    assert payload["level"] == "INFO"


def test_formatter_records_exception_type_only() -> None:
    try:
        raise ValueError("ahmad@example.com")
    except ValueError:
        record = logging.LogRecord("t", logging.ERROR, __file__, 1, "boom", None, sys.exc_info())
    payload = json.loads(JsonFormatter().format(record))
    assert payload["error_type"] == "ValueError"
    assert "ahmad" not in json.dumps(payload)
