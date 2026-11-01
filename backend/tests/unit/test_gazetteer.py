import pytest

from app.domain.gazetteer import (
    OTHER_PROVINCE,
    PROVINCE_CITIES,
    city_count,
    is_known_city,
    province_of,
)


def test_gazetteer_has_at_least_sixty_cities() -> None:
    assert city_count() >= 60


@pytest.mark.parametrize(
    ("city", "province"),
    [
        ("Lahore", "Punjab"),
        ("sargodha", "Punjab"),
        ("  KARACHI ", "Sindh"),
        ("Peshawar", "Khyber Pakhtunkhwa"),
        ("Quetta", "Balochistan"),
        ("Islamabad", "Islamabad Capital Territory"),
        ("Skardu", "Gilgit-Baltistan"),
        ("Muzaffarabad", "Azad Jammu and Kashmir"),
        ("Dera Ghazi Khan", "Punjab"),
        ("D.G. Khan", "Punjab"),
        ("Pindi", "Punjab"),
        ("Atlantis", OTHER_PROVINCE),
        ("", OTHER_PROVINCE),
    ],
)
def test_province_lookup(city: str, province: str) -> None:
    assert province_of(city) == province


def test_known_city() -> None:
    assert is_known_city("Multan")
    assert not is_known_city("Gotham")


def test_each_city_maps_to_exactly_one_province() -> None:
    seen: dict[str, str] = {}
    for province, cities in PROVINCE_CITIES.items():
        for city in cities:
            assert city.lower() not in seen, city
            seen[city.lower()] = province
