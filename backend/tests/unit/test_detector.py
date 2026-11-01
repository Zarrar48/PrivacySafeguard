from collections.abc import Sequence

from app.domain.detection import SpanMatch
from app.domain.entities import Dataset
from app.domain.enums import Category, EntityType, FileFormat
from app.infrastructure.detection import HybridEntityDetector


class FakeAnalyzer:
    def __init__(self, table: dict[str, list[SpanMatch]]) -> None:
        self.table = table
        self.calls: list[list[str]] = []

    def analyze(self, values: Sequence[str]) -> list[list[SpanMatch]]:
        self.calls.append(list(values))
        return [self.table.get(value, []) for value in values]


def dataset(**columns: list[str]) -> Dataset:
    return Dataset(tuple(columns), dict(columns), FileFormat.CSV)


def person(value: str) -> SpanMatch:
    return SpanMatch(EntityType.PERSON, 0, len(value), 0.85)


def test_header_and_values_combine() -> None:
    table = {"Ali Khan": [person("Ali Khan")], "Sara Ahmed": [person("Sara Ahmed")]}
    detector = HybridEntityDetector(FakeAnalyzer(table), 100)
    (entity,) = detector.detect(dataset(name=["Ali Khan", "Sara Ahmed", ""]), {})
    assert entity.entity_type == EntityType.PERSON
    assert entity.category == Category.DIRECT_IDENTIFIER
    assert entity.confidence == 0.94
    assert entity.occurrence_count == 2
    assert entity.masked_sample == "A** ****"


def test_unlabelled_columns_are_detected_from_values() -> None:
    values = ["35202-1234567-1", "35201-7654321-2", "none"]
    table = {
        values[0]: [SpanMatch(EntityType.PK_CNIC, 0, 15, 0.9)],
        values[1]: [SpanMatch(EntityType.PK_CNIC, 0, 15, 0.9)],
    }
    (entity,) = HybridEntityDetector(FakeAnalyzer(table), 100).detect(dataset(col=values), {})
    assert entity.entity_type == EntityType.PK_CNIC
    assert entity.confidence == 0.6
    assert entity.occurrence_count == 2


def test_numeric_columns_skip_language_analysis() -> None:
    analyzer = FakeAnalyzer({})
    detector = HybridEntityDetector(analyzer, 100)
    found = detector.detect(dataset(age=["21", "24"], city=["Lahore", "Multan"]), {})
    assert [(e.column, e.entity_type) for e in found] == [
        ("age", EntityType.AGE),
        ("city", EntityType.CITY),
    ]
    assert analyzer.calls == []


def test_header_only_columns_count_every_cell() -> None:
    detector = HybridEntityDetector(FakeAnalyzer({}), 100)
    (entity,) = detector.detect(dataset(department=["AI", "CS", "", "SE"]), {})
    assert entity.entity_type == EntityType.DEPARTMENT
    assert entity.confidence == 0.6
    assert entity.occurrence_count == 3


def test_empty_and_unremarkable_columns_are_ignored() -> None:
    detector = HybridEntityDetector(FakeAnalyzer({}), 100)
    assert detector.detect(dataset(name=["", " "], notes=["abc", "def"]), {}) == ()


def test_overrides_change_or_remove_columns() -> None:
    detector = HybridEntityDetector(FakeAnalyzer({}), 100)
    data = dataset(code=["A1", "B2"], age=["21", "24"])
    found = detector.detect(data, {"code": EntityType.PK_CNIC, "age": None})
    assert [(e.column, e.entity_type, e.confidence) for e in found] == [
        ("code", EntityType.PK_CNIC, 0.99)
    ]


def test_duplicates_are_analyzed_once_and_long_values_are_trimmed() -> None:
    analyzer = FakeAnalyzer({})
    detector = HybridEntityDetector(analyzer, 100)
    detector.detect(dataset(col=["same", "same", "same", "x" * 1000]), {})
    (call,) = analyzer.calls
    assert call == ["same", "x" * 300]
