import pytest

from app.domain.catalog import category_of
from app.domain.entities import AppliedPolicy, Dataset, DetectedEntity
from app.domain.enums import EntityType as E
from app.domain.enums import FileFormat, RiskLevel
from app.domain.enums import ProtectionMethod as M
from app.domain.risk import (
    Treatment,
    assess_risk,
    column_risk,
    exposure_of,
    level_for,
    treatments_from,
)


def detected(column: str, kind: E, confidence: float = 1.0) -> DetectedEntity:
    return DetectedEntity(column, kind, category_of(kind), confidence, 1, "x")


def dataset(**columns: list[str]) -> Dataset:
    return Dataset(tuple(columns), dict(columns), FileFormat.CSV)


@pytest.mark.parametrize(
    ("score", "level"),
    [
        (0, RiskLevel.LOW),
        (25, RiskLevel.LOW),
        (26, RiskLevel.MEDIUM),
        (50, RiskLevel.MEDIUM),
        (51, RiskLevel.HIGH),
        (75, RiskLevel.HIGH),
        (76, RiskLevel.CRITICAL),
        (100, RiskLevel.CRITICAL),
    ],
)
def test_level_thresholds(score: int, level: RiskLevel) -> None:
    assert level_for(score) == level


@pytest.mark.parametrize(
    ("treatment", "expected"),
    [
        (Treatment(M.NONE), 1.0),
        (Treatment(M.GENERALIZE), 0.4),
        (Treatment(M.MASK), 0.3),
        (Treatment(M.PSEUDONYMIZE), 0.15),
        (Treatment(M.HASH, salted=True), 0.1),
        (Treatment(M.HASH, salted=False), 0.3),
        (Treatment(M.REDACT), 0.0),
    ],
)
def test_exposure_multipliers(treatment: Treatment, expected: float) -> None:
    assert exposure_of(treatment) == expected


def test_column_risk_multiplies_the_four_factors() -> None:
    entity = detected("email", E.EMAIL_ADDRESS, 0.9)
    risk = column_risk(["a", "b", "b", ""], entity, Treatment(M.MASK))
    assert risk.sensitivity == 0.8
    assert risk.exposure == pytest.approx(0.3 * 0.75)
    assert risk.uniqueness == pytest.approx(2 / 3)
    assert risk.score == pytest.approx(0.8 * 0.3 * 0.75 * 0.9 * (2 / 3))


def test_empty_column_has_no_risk() -> None:
    risk = column_risk(["", " "], detected("a", E.PERSON), Treatment())
    assert risk.score == 0.0


def test_dataset_score_blends_peak_and_top_three_average() -> None:
    data = dataset(
        a=["1", "2"],
        b=["1", "2"],
        c=["1", "2"],
        d=["1", "2"],
    )
    entities = [
        detected("a", E.PK_CNIC),
        detected("b", E.PK_PHONE),
        detected("c", E.EMAIL_ADDRESS),
        detected("d", E.AGE),
    ]
    assessment = assess_risk(data, entities)
    peak = 1.0
    top_three = (1.0 + 0.85 + 0.8) / 3
    assert assessment.score == round(100 * (0.7 * peak + 0.3 * top_three))
    assert [driver.column for driver in assessment.drivers] == ["a", "b", "c"]
    assert assessment.level == RiskLevel.CRITICAL


def test_no_entities_means_zero_risk() -> None:
    assessment = assess_risk(dataset(a=["1"]), [])
    assert (assessment.score, assessment.level, assessment.drivers) == (0, RiskLevel.LOW, ())


def test_redacting_everything_brings_risk_to_zero() -> None:
    data = dataset(a=["x", "y"])
    treatments = {"a": Treatment(M.REDACT)}
    assessment = assess_risk(data, [detected("a", E.PK_CNIC)], treatments)
    assert assessment.score == 0
    assert assessment.drivers == ()


def test_uniqueness_is_computed_on_transformed_values() -> None:
    entity = [detected("age", E.AGE)]
    raw = assess_risk(dataset(age=["21", "22", "23", "24"]), entity)
    banded = assess_risk(dataset(age=["18-25"] * 4), entity, {"age": Treatment(M.GENERALIZE)})
    assert banded.score < raw.score


def test_treatments_follow_applied_policies() -> None:
    applied = [
        AppliedPolicy("a", E.EMAIL_ADDRESS, M.HASH, M.HASH, {}, False, salted=False),
        AppliedPolicy("b", E.PERSON, M.GENERALIZE, M.REDACT, {}, True),
    ]
    treatments = treatments_from(applied)
    assert treatments["a"] == Treatment(M.HASH, salted=False)
    assert treatments["b"] == Treatment(M.REDACT, salted=True)


def test_unsalted_hash_scores_higher_than_salted() -> None:
    data = dataset(email=["a", "b", "c"])
    entity = [detected("email", E.EMAIL_ADDRESS)]
    salted = assess_risk(data, entity, {"email": Treatment(M.HASH, salted=True)})
    unsalted = assess_risk(data, entity, {"email": Treatment(M.HASH, salted=False)})
    assert unsalted.score > salted.score
