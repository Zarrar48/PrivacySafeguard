from collections.abc import Callable, Sequence

import numpy as np
import numpy.typing as npt

CHUNK_CELLS = 65_536

Counts = npt.NDArray[np.int64]


# Bounds the memory that a vectorized cipher needs for one very long column.
def chunked(
    values: Sequence[str], run: Callable[[Sequence[str]], list[str]], size: int = CHUNK_CELLS
) -> list[str]:
    if len(values) <= size:
        return run(values)
    result: list[str] = []
    for start in range(0, len(values), size):
        result.extend(run(values[start : start + size]))
    return result


def offsets(counts: Counts) -> Counts:
    return np.concatenate(([0], np.cumsum(counts)[:-1])).astype(np.int64)


def split_by_lengths[Text: (bytes, str)](text: Text, lengths: Counts) -> list[Text]:
    ends: list[int] = np.cumsum(lengths).tolist()
    starts = [0, *ends[:-1]]
    return [text[start:end] for start, end in zip(starts, ends, strict=True)]


# CBC chains inside a cell, so cells advance one block position at a time.
# Longest cells come first; position p covers the first active[p] of them.
def chain_plan(counts: Counts) -> tuple[Counts, list[int]]:
    order = np.argsort(-counts, kind="stable").astype(np.int64)
    if not len(counts):
        return order, []
    descending = -counts[order]
    positions = np.arange(int(-descending[0]))
    active: list[int] = np.searchsorted(descending, -positions, side="left").tolist()
    return order, active
