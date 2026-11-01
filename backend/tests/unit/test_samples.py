import random
import string

import pytest

from app.domain.samples import MAX_SAMPLE_LENGTH, masked_sample


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("35202-1234567-1", "3****-*******-*"),
        ("ahmad@example.com", "a****@*******.***"),
        ("Ahmad Ibrahim", "A**** *******"),
        ("21", "2*"),
        ("A", "*"),
        ("  Lahore  ", "L*****"),
        ("", ""),
        ("--", "**"),
    ],
)
def test_masked_sample(value: str, expected: str) -> None:
    assert masked_sample(value) == expected


def test_masked_sample_never_reveals_values_of_four_or_more_characters() -> None:
    rng = random.Random(7)
    alphabet = string.ascii_letters + string.digits + " -+@._"
    for _ in range(2000):
        value = "".join(rng.choice(alphabet) for _ in range(rng.randrange(4, 30))).strip()
        if len(value) < 4:
            continue
        sample = masked_sample(value)
        revealed = [char for char in sample if char.isalnum()]
        assert len(revealed) <= 1
        assert sample != value


def test_masked_sample_is_truncated() -> None:
    assert len(masked_sample("x" * 500)) == MAX_SAMPLE_LENGTH
