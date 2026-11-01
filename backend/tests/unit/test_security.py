import pytest

from app.core.security import MAX_DISPLAY_NAME, sanitize_filename, sanitize_stem


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("report.csv", "report.csv"),
        ("../../etc/passwd", "passwd"),
        ("..\\..\\windows\\win.ini", "win.ini"),
        ("C:\\Users\\someone\\evil.csv", "evil.csv"),
        ("/srv/files/data.xlsx", "data.xlsx"),
        ("my data (final) v2.csv", "my data final v2.csv"),
        ("....hidden.csv", "hidden.csv"),
        ("name\x00.csv", "name.csv"),
        ("", "dataset"),
        ("///", "dataset"),
        ("..", "dataset"),
    ],
)
def test_sanitize_filename(raw: str, expected: str) -> None:
    assert sanitize_filename(raw) == expected


def test_sanitize_filename_limits_length() -> None:
    assert len(sanitize_filename("a" * 500 + ".csv")) <= MAX_DISPLAY_NAME


def test_sanitize_filename_drops_non_ascii() -> None:
    assert sanitize_filename("naïve file.csv") == "nave file.csv"


def test_sanitize_stem_removes_extension() -> None:
    assert sanitize_stem("employees.final.csv") == "employees.final"
    assert sanitize_stem("../x/people.xlsx") == "people"
    assert sanitize_stem("...") == "dataset"
