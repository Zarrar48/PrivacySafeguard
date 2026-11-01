import logging
import re
import time
import uuid

from fastapi.responses import JSONResponse
from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.errors import error_body
from app.core.logging import request_id_var
from app.core.security import API_CSP, DOCS_CSP, SECURITY_HEADERS
from app.domain.errors import DomainError, FileTooLarge

logger = logging.getLogger("privacyguard.access")

PAYLOAD_TOO_LARGE = 413
REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9-]{8,64}$")
DOCS_PATHS = ("/docs", "/openapi.json")
STATIC_PREFIX = "/docs-assets/"


def _request_id(scope: Scope) -> str:
    supplied = Headers(scope=scope).get("x-request-id", "")
    return supplied if REQUEST_ID_PATTERN.fullmatch(supplied) else uuid.uuid4().hex


class BodySizeLimitMiddleware:
    def __init__(self, app: ASGIApp, limit: int) -> None:
        self.app = app
        self.limit = limit

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        declared = Headers(scope=scope).get("content-length", "")
        if declared.isdigit() and int(declared) > self.limit:
            body = error_body(FileTooLarge.code, FileTooLarge.message, request_id_var.get())
            await JSONResponse(body, status_code=PAYLOAD_TOO_LARGE)(scope, receive, send)
            return
        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.limit:
                    raise HTTPException(status_code=PAYLOAD_TOO_LARGE)
            return message

        await self.app(scope, limited_receive, send)


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = _request_id(scope)
        token = request_id_var.set(request_id)
        started = time.perf_counter()
        status_code = 500
        response_started = False
        path: str = scope["path"]

        async def send_with_headers(message: Message) -> None:
            nonlocal status_code, response_started
            if message["type"] == "http.response.start":
                response_started = True
                status_code = message["status"]
                headers = MutableHeaders(scope=message)
                headers["X-Request-ID"] = request_id
                for name, value in SECURITY_HEADERS.items():
                    headers[name] = value
                headers["Content-Security-Policy"] = self._csp(path)
                if not (path.startswith(STATIC_PREFIX) or path in DOCS_PATHS):
                    headers.setdefault("Cache-Control", "no-store")
            await send(message)

        try:
            await self.app(scope, receive, send_with_headers)
        except Exception as error:
            logger.error("unhandled error: %s", type(error).__name__)
            if not response_started:
                body = error_body(DomainError.code, DomainError.message, request_id)
                await JSONResponse(body, status_code=500)(scope, receive, send_with_headers)
        finally:
            elapsed_ms = round((time.perf_counter() - started) * 1000)
            logger.info("%s %s %s %dms", scope["method"], path, status_code, elapsed_ms)
            request_id_var.reset(token)

    @staticmethod
    def _csp(path: str) -> str:
        return DOCS_CSP if path in DOCS_PATHS else API_CSP
