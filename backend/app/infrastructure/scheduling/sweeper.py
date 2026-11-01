import asyncio
import contextlib
import logging
from collections.abc import Callable

logger = logging.getLogger("privacyguard.sweeper")

DEFAULT_INTERVAL_SECONDS = 60.0


class PeriodicSweeper:
    def __init__(
        self, action: Callable[[], object], interval_seconds: float = DEFAULT_INTERVAL_SECONDS
    ) -> None:
        self._action = action
        self._interval = interval_seconds
        self._stop = asyncio.Event()
        self._task: asyncio.Task[None] | None = None

    async def start(self) -> None:
        await self._run_once()
        self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        self._stop.set()
        if self._task is not None:
            await self._task
            self._task = None

    async def _loop(self) -> None:
        while not self._stop.is_set():
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(self._stop.wait(), timeout=self._interval)
            if not self._stop.is_set():
                await self._run_once()

    async def _run_once(self) -> None:
        try:
            await asyncio.to_thread(self._action)
        except Exception as error:
            logger.error("sweep failed: %s", type(error).__name__)
