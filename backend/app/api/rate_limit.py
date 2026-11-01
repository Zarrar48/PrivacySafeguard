import threading
import time
from collections import deque
from collections.abc import Callable

from fastapi import Request

from app.domain.errors import RateLimited

WINDOW_SECONDS = 60.0
MAX_TRACKED_CLIENTS = 4096


class SlidingWindowLimiter:
    def __init__(
        self,
        limit: int,
        window_seconds: float = WINDOW_SECONDS,
        now: Callable[[], float] = time.monotonic,
    ) -> None:
        self._limit = limit
        self._window = window_seconds
        self._now = now
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, client: str) -> bool:
        moment = self._now()
        with self._lock:
            hits = self._hits.setdefault(client, deque())
            while hits and moment - hits[0] >= self._window:
                hits.popleft()
            if len(hits) >= self._limit:
                return False
            hits.append(moment)
            self._prune(moment)
            return True

    def _prune(self, moment: float) -> None:
        if len(self._hits) <= MAX_TRACKED_CLIENTS:
            return
        stale = [
            client
            for client, hits in self._hits.items()
            if not hits or moment - hits[-1] >= self._window
        ]
        for client in stale:
            del self._hits[client]


def enforce_rate_limit(request: Request) -> None:
    limiter: SlidingWindowLimiter = request.app.state.container.limiter
    host = request.client.host if request.client else "unknown"
    if not limiter.allow(host):
        raise RateLimited
