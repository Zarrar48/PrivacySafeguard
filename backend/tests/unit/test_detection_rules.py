import pytest

from app.domain.detection import (
    HEADER_ONLY_CONFIDENCE,
    Evidence,
    SpanMatch,
    choose_entity,
    deterministic_evidence,
    evidence_from_matches,
    needs_language_analysis,
    resolve_overlaps,
    sample_values,
)
from app.domain.enums import EntityType as E


def entity_set(evidence: list[Evidence]) -> set[E]:
    return {item.entity_type for item in evidence}


# --- Sampling ---
def test_sample_keeps_everything_under_the_limit() -> None:
    assert sample_values([" a ", "", "b", "  "], 10) == ["a", "b"]


def test_sample_strides_across_large_columns() -> None:
    values = [str(index) for index in range(1000)]
    sample = sample_values(values, 10)
    assert len(sample) == 10
    assert sample[0] == "0"
    assert sample[-1] == "900"


# --- Overlaps ---
def test_custom_patterns_outrank_overlapping_nlp_results() -> None:
    matches = [
        SpanMatch(E.DATE_TIME, 0, 15, 0.85),
        SpanMatch(E.PK_CNIC, 0, 15, 0.9),
        SpanMatch(E.PHONE_NUMBER, 0, 15, 0.4),
    ]
    assert [m.entity_type for m in resolve_overlaps(matches)] == [E.PK_CNIC]


def test_phone_prefix_not_swallowed_by_date_span() -> None:
    matches = [
        SpanMatch(E.DATE_TIME, 4, 15, 0.85),
        SpanMatch(E.PK_PHONE, 0, 15, 0.8),
        SpanMatch(E.PHONE_NUMBER, 0, 15, 0.4),
    ]
    assert [m.entity_type for m in resolve_overlaps(matches)] == [E.PK_PHONE]


def test_unlisted_entities_are_dropped() -> None:
    assert resolve_overlaps([SpanMatch(E.AGE, 0, 2, 1.0), SpanMatch(E.SALARY, 0, 2, 1.0)]) == []


def test_email_outranks_person_inside_it() -> None:
    matches = [SpanMatch(E.PERSON, 0, 5, 0.85), SpanMatch(E.EMAIL_ADDRESS, 0, 17, 1.0)]
    assert [m.entity_type for m in resolve_overlaps(matches)] == [E.EMAIL_ADDRESS]


def test_disjoint_matches_are_both_kept() -> None:
    matches = [SpanMatch(E.PERSON, 0, 5, 0.85), SpanMatch(E.LOCATION, 10, 16, 0.85)]
    assert [m.entity_type for m in resolve_overlaps(matches)] == [E.PERSON, E.LOCATION]


# --- Language evidence ---
def test_partial_spans_do_not_count_as_whole_value_matches() -> None:
    values = ["Ali Khan", "Lives near Ali Khan Road in Lahore city"]
    per_value = [
        [SpanMatch(E.PERSON, 0, 8, 0.85)],
        [SpanMatch(E.PERSON, 11, 19, 0.85)],
    ]
    (item,) = evidence_from_matches(values, per_value)
    assert item.entity_type == E.PERSON
    assert item.match_ratio == pytest.approx(0.5)
    assert item.mean_score == pytest.approx(0.85)


def test_no_values_means_no_evidence() -> None:
    assert evidence_from_matches([], []) == []


# --- Deterministic evidence ---
def test_age_needs_a_header_hint() -> None:
    assert E.AGE not in entity_set(deterministic_evidence((), ["21", "24"]))
    with_hint = deterministic_evidence((E.AGE,), ["21", "24", "x"])
    (item,) = [e for e in with_hint if e.entity_type == E.AGE]
    assert item.match_ratio == pytest.approx(2 / 3)


def test_cities_are_found_without_a_header() -> None:
    evidence = deterministic_evidence((), ["Lahore", "Sargodha", "Karachi", "Nowhere"])
    (city,) = [e for e in evidence if e.entity_type == E.CITY]
    assert city.match_ratio == pytest.approx(0.75)


def test_bare_cnic_is_used_only_with_a_cnic_header() -> None:
    values = ["3520212345671", "3520112345672"]
    assert E.PK_CNIC not in entity_set(deterministic_evidence((), values))
    (item,) = [
        e for e in deterministic_evidence((E.PK_CNIC,), values) if e.entity_type == E.PK_CNIC
    ]
    assert item.mean_score == pytest.approx(0.6)


def test_salary_dob_and_gender_checks() -> None:
    assert E.SALARY in entity_set(deterministic_evidence((E.SALARY,), ["50,000", "Rs. 60000"]))
    assert E.DATE_OF_BIRTH in entity_set(
        deterministic_evidence((E.DATE_OF_BIRTH,), ["2001-04-15", "15/04/2002"])
    )
    assert E.GENDER in entity_set(deterministic_evidence((), ["Male", "female", "F"]))


def test_empty_sample_has_no_evidence() -> None:
    assert deterministic_evidence((E.AGE,), []) == []


def test_language_analysis_is_skipped_for_resolved_columns() -> None:
    resolved = [Evidence(E.CITY, 1.0, 0.85)]
    assert not needs_language_analysis(resolved)
    assert needs_language_analysis([Evidence(E.CITY, 0.3, 0.85)])
    assert needs_language_analysis([])


# --- Choosing ---
def test_value_support_with_matching_header_is_boosted_and_capped() -> None:
    choice = choose_entity((E.PK_CNIC,), [Evidence(E.PK_CNIC, 1.0, 0.9)])
    assert choice is not None
    assert (choice.entity_type, choice.confidence, choice.header_only) == (E.PK_CNIC, 0.99, False)


def test_value_only_detection_needs_sixty_percent() -> None:
    assert choose_entity((), [Evidence(E.EMAIL_ADDRESS, 0.59, 1.0)]) is None
    choice = choose_entity((), [Evidence(E.EMAIL_ADDRESS, 0.6, 1.0)])
    assert choice is not None
    assert choice.confidence == pytest.approx(0.6)


def test_header_only_hint_gets_fixed_confidence() -> None:
    choice = choose_entity((E.DEPARTMENT,), [])
    assert choice is not None
    assert choice.header_only
    assert choice.confidence == HEADER_ONLY_CONFIDENCE


def test_values_beat_a_disagreeing_header() -> None:
    choice = choose_entity((E.PK_PHONE,), [Evidence(E.EMAIL_ADDRESS, 1.0, 1.0)])
    assert choice is not None
    assert choice.entity_type == E.EMAIL_ADDRESS


def test_department_header_ignores_fuzzy_location_evidence() -> None:
    choice = choose_entity((E.DEPARTMENT,), [Evidence(E.LOCATION, 0.9, 0.85)])
    assert choice is not None
    assert choice.entity_type == E.DEPARTMENT


def test_city_header_ignores_fuzzy_person_evidence() -> None:
    choice = choose_entity((E.CITY,), [Evidence(E.PERSON, 1.0, 0.85)])
    assert choice is not None
    assert choice.entity_type == E.CITY


def test_fuzzy_evidence_counts_without_a_header() -> None:
    choice = choose_entity((), [Evidence(E.PERSON, 0.9, 0.85)])
    assert choice is not None
    assert choice.entity_type == E.PERSON


def test_most_specific_header_hint_wins_when_unsupported() -> None:
    choice = choose_entity((E.DEPARTMENT, E.PERSON), [])
    assert choice is not None
    assert choice.entity_type == E.DEPARTMENT


def test_nothing_found_returns_none() -> None:
    assert choose_entity((), []) is None
