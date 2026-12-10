from typing import cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.errors import error_body
from app.core.logging import request_id_var
from app.domain.errors import DomainError, FileTooLarge, ValidationFailed

STATUS_BY_CODE: dict[str, int] = {
    "unsupported_file_type": 415,
    "file_too_large": 413,
    "invalid_file": 422,
    "validation_error": 422,
    "file_not_found": 404,
    "job_not_found": 404,
    "expired": 410,
    "decryption_failed": 400,
    "nothing_to_decrypt": 422,
    "no_key": 404,
    "vault_locked": 401,
    "unlock_failed": 401,
    "unlock_not_set_up": 409,
    "history_entry_not_found": 404,
    "saved_key_not_found": 404,
    "rate_limited": 429,
    "internal_error": 500,
}

NOT_FOUND_MESSAGE = "The requested resource was not found."
METHOD_NOT_ALLOWED_MESSAGE = "This method is not allowed for the requested resource."


def error_response(code: str, message: str, status_code: int) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content=error_body(code, message, request_id_var.get()),
        headers={"Cache-Control": "no-store"},
    )


async def handle_domain_error(_: Request, error: Exception) -> JSONResponse:
    domain_error = cast(DomainError, error)
    code = domain_error.code
    return error_response(code, domain_error.message, STATUS_BY_CODE.get(code, 500))


async def handle_validation_error(_: Request, __: Exception) -> JSONResponse:
    return error_response(ValidationFailed.code, ValidationFailed.message, 422)


async def handle_http_error(_: Request, error: Exception) -> JSONResponse:
    status_code = cast(StarletteHTTPException, error).status_code
    if status_code == 405:
        return error_response("method_not_allowed", METHOD_NOT_ALLOWED_MESSAGE, 405)
    if status_code == 404:
        return error_response("not_found", NOT_FOUND_MESSAGE, 404)
    if status_code == 413:
        return error_response(FileTooLarge.code, FileTooLarge.message, 413)
    if status_code < 500:
        return error_response(ValidationFailed.code, ValidationFailed.message, status_code)
    return error_response("internal_error", DomainError.message, status_code)


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(DomainError, handle_domain_error)
    app.add_exception_handler(RequestValidationError, handle_validation_error)
    app.add_exception_handler(StarletteHTTPException, handle_http_error)
