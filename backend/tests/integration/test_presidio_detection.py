import importlib.util
from pathlib import Path

import pytest
import tldextract

from app.domain.entities import Dataset
from app.domain.enums import Category, EntityType, FileFormat
from app.infrastructure.detection import HybridEntityDetector, PresidioValueAnalyzer
from app.infrastructure.parsers import TabularReader

pytestmark = pytest.mark.slow

SAMPLE = Path(__file__).resolve().parents[3] / "sample_data"


def load_sample(sample_csv_bytes: bytes) -> Dataset:
    return TabularReader(1000, 50).read(sample_csv_bytes, FileFormat.CSV, None).dataset


def by_column(entities: tuple) -> dict:
    return {entity.column: entity for entity in entities}


def test_sample_csv_columns_are_classified(
    detector: HybridEntityDetector, sample_csv_bytes: bytes
) -> None:
    found = by_column(detector.detect(load_sample(sample_csv_bytes), {}))
    expected = {
        "name": (EntityType.PERSON, Category.DIRECT_IDENTIFIER),
        "cnic": (EntityType.PK_CNIC, Category.CRITICAL_IDENTIFIER),
        "phone": (EntityType.PK_PHONE, Category.DIRECT_IDENTIFIER),
        "email": (EntityType.EMAIL_ADDRESS, Category.DIRECT_IDENTIFIER),
        "age": (EntityType.AGE, Category.QUASI_IDENTIFIER),
        "city": (EntityType.CITY, Category.QUASI_IDENTIFIER),
        "department": (EntityType.DEPARTMENT, Category.QUASI_IDENTIFIER),
        "salary": (EntityType.SALARY, Category.SENSITIVE_ATTRIBUTE),
    }
    assert {name: (e.entity_type, e.category) for name, e in found.items()} == expected


def test_sample_csv_confidences_and_counts(
    detector: HybridEntityDetector, sample_csv_bytes: bytes
) -> None:
    found = by_column(detector.detect(load_sample(sample_csv_bytes), {}))
    assert found["cnic"].confidence == 0.99
    assert found["phone"].confidence == pytest.approx(0.89)
    assert found["department"].confidence == 0.6
    assert all(entity.occurrence_count == 3 for entity in found.values())


def test_masked_samples_hide_raw_values(
    detector: HybridEntityDetector, sample_csv_bytes: bytes
) -> None:
    dataset = load_sample(sample_csv_bytes)
    for entity in detector.detect(dataset, {}):
        raw_values = set(dataset.column(entity.column))
        assert entity.masked_sample not in raw_values or len(entity.masked_sample) < 4


def test_unlabelled_pakistani_identifiers_are_found(detector: HybridEntityDetector) -> None:
    data = {
        "a": ["35202-1234567-1", "35201-7654321-2", "35203-1122334-3"],
        "b": ["+92 301 1234567", "03021234567", "0303-1122334"],
        "c": ["ahmad@example.com", "ali@example.com", "sara@example.com"],
    }
    dataset = Dataset(tuple(data), data, FileFormat.CSV)
    found = by_column(detector.detect(dataset, {}))
    assert found["a"].entity_type == EntityType.PK_CNIC
    assert found["b"].entity_type == EntityType.PK_PHONE
    assert found["c"].entity_type == EntityType.EMAIL_ADDRESS


def test_foreign_phone_numbers_stay_generic(presidio_analyzer: PresidioValueAnalyzer) -> None:
    (matches,) = presidio_analyzer.analyze(["+1 415 555 2671"])
    assert EntityType.PHONE_NUMBER in {match.entity_type for match in matches}
    assert EntityType.PK_PHONE not in {match.entity_type for match in matches}


def test_landline_and_extra_digits_are_not_pakistani_mobiles(
    presidio_analyzer: PresidioValueAnalyzer,
) -> None:
    for value in ["042-35761234", "123453011234567", "35202-1234567-10"]:
        (matches,) = presidio_analyzer.analyze([value])
        kinds = {match.entity_type for match in matches}
        assert EntityType.PK_PHONE not in kinds
        assert EntityType.PK_CNIC not in kinds


def test_synthetic_dataset_is_detected(detector: HybridEntityDetector) -> None:
    spec = importlib.util.spec_from_file_location(
        "generate_sample_data", SAMPLE / "generate_sample_data.py"
    )
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    rows = module.build_rows(200, 42)
    columns = {name: [row[index] for row in rows] for index, name in enumerate(module.HEADER)}
    dataset = Dataset(tuple(columns), columns, FileFormat.CSV)
    found = by_column(detector.detect(dataset, {}))
    assert found["cnic"].entity_type == EntityType.PK_CNIC
    assert found["phone"].entity_type == EntityType.PK_PHONE
    assert found["email"].entity_type == EntityType.EMAIL_ADDRESS
    assert found["name"].entity_type == EntityType.PERSON
    assert found["city"].entity_type == EntityType.CITY
    assert found["salary"].entity_type == EntityType.SALARY


def test_tldextract_never_fetches_the_suffix_list(presidio_analyzer: PresidioValueAnalyzer) -> None:
    extractor = tldextract.tldextract.TLD_EXTRACTOR
    assert extractor.suffix_list_urls == ()
    (matches,) = presidio_analyzer.analyze(["someone@example.co.uk"])
    assert EntityType.EMAIL_ADDRESS in {match.entity_type for match in matches}


def test_detection_makes_no_outbound_lookups(
    detector: HybridEntityDetector, sample_csv_bytes: bytes, lookup_attempts: list[str]
) -> None:
    detector.detect(load_sample(sample_csv_bytes), {})
    assert lookup_attempts == []
