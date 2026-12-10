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
    assert suggested["cnic"] == "fernet"
    assert suggested["email"] == "fernet"
    assert suggested["name"] == "fernet"
    assert suggested["salary"] == "fernet"
    assert suggested["department"] == "none"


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
    for column in ("name", "cnic", "phone", "email", "age", "city", "salary"):
        assert re.fullmatch(r"PG1\.[0-9a-f]{12}\.[A-Za-z0-9_-]+=*", row[column]), column
    assert row["department"] == "AI"
    assert body["risk_before"]["score"] >= 76
    assert body["risk_after"]["score"] <= 25
    assert body["risk_after"]["level"] == "low"
    assert len(body["policy_applied"]) == 8


def test_sample_csv_headline_scores(client: TestClient, sample_csv_bytes: bytes) -> None:
    file_id = upload(client, sample_csv_bytes)
    body = client.post(f"/api/v1/files/{file_id}/protect-preview", json={}).json()
    assert 92 <= body["risk_before"]["score"] <= 98
    assert 10 <= body["risk_after"]["score"] <= 20


def test_protect_preview_honours_requested_ciphers(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    file_id = upload(client, sample_csv_bytes)
    response = client.post(
        f"/api/v1/files/{file_id}/protect-preview",
        json={
            "policy": [
                {"column": "cnic", "method": "rsa"},
                {"column": "age", "method": "saes"},
                {"column": "email", "method": "vigenere"},
                {"column": "name", "method": "monoalphabetic"},
                {"column": "city", "method": "none"},
            ],
        },
    )
    body = response.json()
    row = dict(zip(body["columns"], body["rows"][0], strict=True))
    assert row["cnic"].startswith("PGR.")
    assert re.fullmatch(r"PGS\.[0-9a-f]{12}\.(?:[0-9a-f]{4}){2,}", row["age"])
    assert row["email"].startswith("PGV.")
    assert "@" in row["email"]
    assert row["name"].startswith("PGM.")
    assert row["city"] == "Sargodha"
    applied = {item["column"]: item["method"] for item in body["policy_applied"]}
    assert applied == {
        "name": "monoalphabetic",
        "cnic": "rsa",
        "phone": "fernet",
        "email": "vigenere",
        "age": "saes",
        "city": "none",
        "salary": "fernet",
        "department": "none",
    }


def test_classical_ciphers_leave_more_risk_than_modern_ones(
    client: TestClient, sample_csv_bytes: bytes
) -> None:
    file_id = upload(client, sample_csv_bytes)
    columns = ["name", "cnic", "phone", "email", "age", "city", "salary"]

    def risk_after(method: str) -> int:
        policy = [{"column": column, "method": method} for column in columns]
        body = client.post(
            f"/api/v1/files/{file_id}/protect-preview", json={"policy": policy}
        ).json()
        return int(body["risk_after"]["score"])

    assert risk_after("rsa") < risk_after("saes") < risk_after("monoalphabetic")


@pytest.mark.parametrize(
    "policy",
    [
        [{"column": "ghost", "method": "fernet"}],
        [{"column": "age", "method": "shred"}],
        [{"column": "age", "method": "mask"}],
        [{"column": "age", "method": "fernet", "params": {"text": "x"}}],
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
