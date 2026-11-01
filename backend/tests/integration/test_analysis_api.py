import re

import pytest
from fastapi.testclient import TestClient

SAMPLE_VALUES = [
    "Ahmad Ibrahim",
    "Ali Khan",
    "Sara Ahmed",
    "35202-1234567-1",
    "35201-7654321-2",
    "35203-1122334-3",
    "+92 301 1234567",
    "+92 302 7654321",
    "03031122334",
    "ahmad@example.com",
    "ali@example.com",
    "sara@example.com",
]


def upload(client: TestClient, data: bytes, name: str = "sample.csv") -> str:
    response = client.post("/api/v1/files/upload", files={"file": (name, data)})
    return str(response.json()["file_id"])


def test_analyze_sample_csv(client: TestClient, sample_csv_bytes: bytes) -> None:
    file_id = upload(client, sample_csv_bytes)
    response = client.post(f"/api/v1/files/{file_id}/analyze", json={})
    assert response.status_code == 200
    body = response.json()
    detected = {item["column"]: item["entity_type"] for item in body["entities"]}
    assert detected == {
        "name": "PERSON",
        "cnic": "PK_CNIC",
        "phone": "PK_PHONE",
        "email": "EMAIL_ADDRESS",
        "age": "AGE",
        "city": "CITY",
        "department": "DEPARTMENT",
        "salary": "SALARY",
    }
    first = body["entities"][1]
    assert set(first) == {
        "column",
        "entity_type",
        "category",
        "confidence",
        "occurrence_count",
        "masked_sample",
    }
    assert body["risk_before"]["level"] in {"high", "critical"}
    assert body["risk_before"]["score"] >= 76
    suggested = {item["column"]: item["method"] for item in body["suggested_policy"]}
    assert suggested["cnic"] == "mask"
    assert suggested["email"] == "hash"
    assert suggested["name"] == "pseudonymize"
    assert suggested["salary"] == "generalize"


def test_analyze_accepts_an_empty_body(client: TestClient, sample_csv_bytes: bytes) -> None:
    file_id = upload(client, sample_csv_bytes)
    assert client.post(f"/api/v1/files/{file_id}/analyze").status_code == 200


def test_analyze_never_returns_raw_values(client: TestClient, sample_csv_bytes: bytes) -> None:
    file_id = upload(client, sample_csv_bytes)
    text = client.post(f"/api/v1/files/{file_id}/analyze", json={}).text
    for value in SAMPLE_VALUES:
        assert value not in text


def test_overrides_change_detection(client: TestClient, sample_csv_bytes: bytes) -> None:
    file_id = upload(client, sample_csv_bytes)
    body = client.post(
        f"/api/v1/files/{file_id}/analyze",
        json={
            "overrides": [
                {"column": "department", "entity_type": None},
                {"column": "city", "entity_type": "LOCATION"},
            ]
        },
    ).json()
    detected = {item["column"]: item["entity_type"] for item in body["entities"]}
    assert "department" not in detected
    assert detected["city"] == "LOCATION"


@pytest.mark.parametrize(
    "payload",
    [
        {"overrides": [{"column": "nope", "entity_type": None}]},
        {
            "overrides": [
                {"column": "age", "entity_type": None},
                {"column": "age", "entity_type": "AGE"},
            ]
        },
        {"overrides": [{"column": "age", "entity_type": "NOT_REAL"}]},
        {"unknown": 1},
        {"sheet": 5},
    ],
)
def test_analyze_rejects_invalid_requests(
    client: TestClient, sample_csv_bytes: bytes, payload: dict
) -> None:
    file_id = upload(client, sample_csv_bytes)
    response = client.post(f"/api/v1/files/{file_id}/analyze", json=payload)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_analyze_unknown_file(client: TestClient) -> None:
    response = client.post(f"/api/v1/files/{'0' * 32}/analyze", json={})
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "file_not_found"


def test_protect_preview_applies_default_policy(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    file_id = upload(client, sample_csv_bytes)
    response = client.post(f"/api/v1/files/{file_id}/protect-preview", json={})
    assert response.status_code == 200
    body = response.json()
    row = dict(zip(body["columns"], body["rows"][0], strict=True))
    assert row["name"] == "USER_001"
    assert row["cnic"] == "35202-*******-*"
    assert row["phone"] == "+92 3** *******"
    assert re.fullmatch(r"[0-9a-f]{64}", row["email"])
    assert row["age"] == "18-25"
    assert row["city"] == "Punjab"
    assert row["salary"] == "50k-75k"
    assert row["department"] == "AI"
    assert body["risk_before"]["score"] >= 76
    assert body["risk_after"]["score"] <= 50
    assert body["risk_after"]["level"] in {"low", "medium"}
    assert len(body["policy_applied"]) == 8


def test_sample_csv_headline_scores(client: TestClient, sample_csv_bytes: bytes) -> None:
    file_id = upload(client, sample_csv_bytes)
    body = client.post(f"/api/v1/files/{file_id}/protect-preview", json={}).json()
    assert 92 <= body["risk_before"]["score"] <= 98
    assert 24 <= body["risk_after"]["score"] <= 30


def test_protect_preview_honours_requested_policy(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    file_id = upload(client, sample_csv_bytes)
    response = client.post(
        f"/api/v1/files/{file_id}/protect-preview",
        json={
            "policy": [
                {"column": "cnic", "method": "redact", "params": {"text": "[gone]"}},
                {"column": "age", "method": "generalize", "params": {"band_size": "10"}},
                {"column": "email", "method": "hash"},
            ],
            "options": {"salted_hash": False, "redaction_text": "X"},
        },
    )
    body = response.json()
    row = dict(zip(body["columns"], body["rows"][0], strict=True))
    assert row["cnic"] == "[gone]"
    assert row["age"] == "20-29"
    applied = {item["column"]: item for item in body["policy_applied"]}
    assert applied["email"]["salted"] is False
    assert applied["name"]["applied_method"] == "pseudonymize"


def test_protect_preview_reports_fallbacks(client: TestClient, sample_csv_bytes: bytes) -> None:
    file_id = upload(client, sample_csv_bytes)
    body = client.post(
        f"/api/v1/files/{file_id}/protect-preview",
        json={"policy": [{"column": "name", "method": "generalize"}]},
    ).json()
    applied = {item["column"]: item for item in body["policy_applied"]}
    assert applied["name"]["fallback"] is True
    assert applied["name"]["applied_method"] == "redact"


@pytest.mark.parametrize(
    "policy",
    [
        [{"column": "ghost", "method": "mask"}],
        [{"column": "age", "method": "shred"}],
        [{"column": "age", "method": "mask", "params": {"text": "x"}}],
    ],
)
def test_protect_preview_rejects_invalid_policy(
    client: TestClient, sample_csv_bytes: bytes, policy: list[dict]
) -> None:
    file_id = upload(client, sample_csv_bytes)
    response = client.post(f"/api/v1/files/{file_id}/protect-preview", json={"policy": policy})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_xlsx_sheet_is_analyzed(client: TestClient, sample_xlsx_bytes: bytes) -> None:
    file_id = upload(client, sample_xlsx_bytes, "sample.xlsx")
    body = client.post(f"/api/v1/files/{file_id}/analyze", json={"sheet": "Students"}).json()
    assert {item["column"] for item in body["entities"]} >= {"cnic", "phone", "email"}
    missing = client.post(f"/api/v1/files/{file_id}/analyze", json={"sheet": "Gone"})
    assert missing.status_code == 422
