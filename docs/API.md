# API

Interactive documentation is served at `/docs` (Swagger UI, bundled locally) and the schema at `/openapi.json`. The examples below use `curl` against `http://localhost:8000`.

Every error has the same shape:

```json
{ "error": { "code": "file_not_found", "message": "The file was not found.", "request_id": "3f2a…" } }
```

| Code | Status | Meaning |
|---|---|---|
| `unsupported_file_type` | 415 | Only `.csv`, `.xlsx` and `.xls` are accepted |
| `file_too_large` | 413 | Over `PG_MAX_UPLOAD_MB` |
| `invalid_file` | 422 | Unreadable, empty, too many rows or columns, unknown sheet |
| `validation_error` | 422 | The request body or parameters are invalid |
| `file_not_found`, `job_not_found` | 404 | Unknown, or malformed id |
| `expired` | 410 | The upload, file or key has expired and was removed |
| `decryption_failed` | 400 | Always the same message, whatever the cause |
| `rate_limited` | 429 | Over `PG_RATE_LIMIT_PER_MINUTE` for upload or decrypt |
| `internal_error` | 500 | Generic message, no details |

Messages are fixed strings. They never contain file content, paths, keys or stack traces. Every response carries `X-Request-ID`.

## Health

```bash
curl http://localhost:8000/health
```

```json
{ "status": "ok", "version": "1.0.0" }
```

## Upload

```bash
curl -F "file=@sample_data/sample.csv" http://localhost:8000/api/v1/files/upload
```

Add `-F sheet=Students` to choose a sheet of a workbook. Response `201`:

```json
{
  "file_id": "11a90b11643d4032854896ad3c830899",
  "filename": "sample.csv",
  "size_bytes": 288,
  "format": "csv",
  "sheets": [],
  "selected_sheet": null,
  "row_count": 3,
  "column_count": 8,
  "columns": [{ "name": "age", "dtype": "integer", "missing": 0, "unique": 3 }],
  "preview": { "columns": ["name", "cnic"], "rows": [["Ahmad Ibrahim", "35202-1234567-1"]] },
  "expires_at": "2026-11-01T11:00:00+00:00"
}
```

Every column is read as text, so leading zeros survive. `dtype` is only a display hint.

## Preview and delete

```bash
curl "http://localhost:8000/api/v1/files/FILE_ID/preview?sheet=Students&limit=20"
curl -X DELETE http://localhost:8000/api/v1/files/FILE_ID
```

## Analyze

Detects sensitive columns and scores the risk. Nothing is changed.

```bash
curl -X POST http://localhost:8000/api/v1/files/FILE_ID/analyze \
  -H "Content-Type: application/json" \
  -d '{"overrides": [{"column": "department", "entity_type": null}]}'
```

`overrides` marks a column as not sensitive (`null`) or forces a type (`"CITY"`). The response holds `entities` (column, type, category, confidence, occurrence count and a masked sample), `risk_before` (score, level, per-column contributions, top drivers) and `suggested_policy`.

## Protect preview

Returns the first 10 protected rows and the projected risk, without storing anything.

```bash
curl -X POST http://localhost:8000/api/v1/files/FILE_ID/protect-preview \
  -H "Content-Type: application/json" \
  -d '{"policy": [{"column": "age", "method": "generalize", "params": {"band_size": "10"}}],
       "options": {"salted_hash": true, "redaction_text": "REDACTED"}}'
```

Methods: `none`, `mask`, `redact`, `pseudonymize`, `hash`, `generalize`. Parameters: `band_size` (generalize age or salary) and `text` (redact). Columns left out of `policy` get the suggested method, so a partial policy never leaves a detected column untouched by accident. Send `"method": "none"` to keep a column. Generalizing a type that has no rule falls back to redact and says so in `policy_applied`.

## Process and encrypt

```bash
curl -X POST http://localhost:8000/api/v1/files/FILE_ID/process-encrypt \
  -H "Content-Type: application/json" -d '{}'
```

An empty body applies the suggested policy. The upload is deleted once the job succeeds. Response:

```json
{
  "job_id": "…",
  "status": "completed",
  "rows_processed": 3,
  "risk_before": { "score": 95, "level": "critical", "columns": [], "drivers": [] },
  "risk_after": { "score": 27, "level": "medium", "columns": [], "drivers": [] },
  "policy_applied": [],
  "protected_preview": { "columns": [], "rows": [] },
  "downloads": {
    "encrypted": { "url": "/api/v1/jobs/…/encrypted", "filename": "sample.pguard", "size_bytes": 640 },
    "key": { "url": "/api/v1/jobs/…/key", "filename": "sample.key", "size_bytes": 45 },
    "audit": { "url": "/api/v1/jobs/…/audit", "filename": "sample.audit.json", "size_bytes": 4700 }
  },
  "key_expires_at": "2026-11-01T10:00:00+00:00",
  "file_expires_at": "2026-11-01T11:00:00+00:00"
}
```

## Jobs

```bash
curl http://localhost:8000/api/v1/jobs/JOB_ID                 # status, risk and expiry
curl -OJ http://localhost:8000/api/v1/jobs/JOB_ID/encrypted   # .pguard
curl -OJ http://localhost:8000/api/v1/jobs/JOB_ID/key         # .key
curl -OJ http://localhost:8000/api/v1/jobs/JOB_ID/audit       # audit JSON
curl -X DELETE http://localhost:8000/api/v1/jobs/JOB_ID       # purge now
```

Downloads send `Content-Disposition: attachment`, `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. With `PG_KEY_DELETE_AFTER_DOWNLOAD=true` the key can be downloaded once.

## Decrypt

```bash
curl -F "file=@sample.pguard" -F "key_file=@sample.key" http://localhost:8000/api/v1/decrypt
curl -F "file=@sample.pguard" -F "key=PASTED_KEY_TEXT" http://localhost:8000/api/v1/decrypt
```

Response:

```json
{
  "job_id": "…",
  "filename": "sample.csv",
  "format": "csv",
  "row_count": 3,
  "columns": ["name", "cnic"],
  "preview": { "columns": ["name", "cnic"], "rows": [["USER_001", "35202-*******-*"]] },
  "expires_at": "2026-11-01T11:00:00+00:00",
  "download": { "url": "/api/v1/jobs/…/decrypted", "filename": "sample.csv", "size_bytes": null }
}
```

The dataset restored is the protected one, not the original. `GET /api/v1/jobs/{job_id}/decrypted` works once; a second request answers `410`.

A `.xls` upload is written back as `.xlsx`, because the legacy format is read-only here.

## Audit report

`schema_version: 1`. It holds the job id, creation time, app version, source file facts, detected columns with masked samples, risk before and after with the top drivers, the policy applied per column (including whether hashes were salted and whether a fallback happened), encryption metadata (algorithm, compression, SHA-256 of the `.pguard` file, expiry times) and the number of spreadsheet formula cells that were neutralized. It never holds a cell value, a key or a salt.
