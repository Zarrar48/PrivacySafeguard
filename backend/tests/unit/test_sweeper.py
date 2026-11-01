import asyncio

import pytest

from app.infrastructure.scheduling import PeriodicSweeper

pytestmark = pytest.mark.anyio


async def test_runs_at_start_then_on_interval_and_stops() -> None:
    calls: list[int] = []
    sweeper = PeriodicSweeper(lambda: calls.append(1), interval_seconds=0.02)
    await sweeper.start()
    assert len(calls) == 1
    await asyncio.sleep(0.15)
    await sweeper.stop()
    count = len(calls)
    assert count >= 3
    await asyncio.sleep(0.06)
    assert len(calls) == count


async def test_failures_do_not_stop_the_loop() -> None:
    calls: list[int] = []

    def flaky() -> None:
        calls.append(1)
        raise RuntimeError("boom")

    sweeper = PeriodicSweeper(flaky, interval_seconds=0.02)
    await sweeper.start()
    await asyncio.sleep(0.1)
    await sweeper.stop()
    assert len(calls) >= 3
