# API

Interactive documentation is served at `/docs` (Swagger UI, bundled locally) and the schema at `/openapi.json`. The examples below use `curl` against `http://localhost:8000`.

Every error has the same shape:

```json
{ "error": { "code": "file_not_found", "message": "The file was not found.", "request_id": "3f2a…" } }
```

| Code | Status | Meaning |
|---|---|---|
| `unsupported_file_type` | 415 | Only `.csv`, `.tsv`, `.txt`, `.xlsx` and `.xls` are accepted |
| `file_too_large` | 413 | Over `PG_MAX_UPLOAD_MB`, or `PG_MAX_DECRYPT_MB` for decrypt |
| `invalid_file` | 422 | Unreadable, empty, too many rows or columns, unknown sheet |
| `validation_error` | 422 | The request body or parameters are invalid |
| `file_not_found`, `job_not_found` | 404 | Unknown, or malformed id |
| `expired` | 410 | The upload or job files have expired and were removed |
| `decryption_failed` | 400 | Always the same message, whatever the cause |
| `nothing_to_decrypt` | 422 | The file holds no PrivacyGuard tokens |
| `no_key` | 404 | The job encrypted no column, so it has no key |
| `vault_locked` | 401 | The key history needs an unlocked session |
| `unlock_failed` | 401 | The device check or the password did not pass |
| `unlock_not_set_up` | 409 | No device lock or password is set up yet |
| `history_entry_not_found`, `saved_key_not_found` | 404 | No saved key for that entry or file |
| `rate_limited` | 429 | Over `PG_RATE_LIMIT_PER_MINUTE` for upload, decrypt, unlock or history, or too many wrong passwords |
| `internal_error` | 500 | Generic message, no details |

Messages are fixed strings. They never contain file content, paths, keys or stack traces. Every response carries `X-Request-ID`.

## Health

```bash
curl http://localhost:8000/health
```

```json
{ "status": "ok", "version": "1.0.0", "mode": "local" }
```

`mode` is `hosted` when `PG_HOSTED=true`. A hosted server has no key history routes, refuses `use_saved_key`, and deletes a job's keys with the job.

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
  -d '{"policy": [{"column": "cnic", "method": "rsa"}, {"column": "name", "method": "vigenere"}]}'
```

Methods, all reversible with their key:

| Method | Cipher | Token prefix |
|---|---|---|
| `none` | Keep the column as it is | none |
| `fernet` | Fernet: AES-128-CBC with HMAC-SHA256 and a random IV per cell (the default) | `PG1` |
| `rsa` | Hybrid: a random AES-256-GCM key per batch, wrapped with RSA-2048 OAEP (SHA-256) and carried in every cell as `2.<wrapped key>.<nonce and ciphertext>` | `PGR` |
| `saes` | Simplified AES: 16-bit blocks, 16-bit key, two rounds, CBC with a random 16-bit IV | `PGS` |
| `vigenere` | Vigenère over the 62 letters and digits, 16-character key | `PGV` |
| `monoalphabetic` | Substitution of the 62 letters and digits by a random permutation | `PGM` |

`saes`, `vigenere` and `monoalphabetic` are teaching ciphers: they open again with their key but do not protect real data. The preview uses throwaway keys. Columns left out of `policy` get the suggested method, so a partial policy never leaves a detected column untouched by accident. Send `"method": "none"` to keep a column. The request accepts only the names above: the removed one-way methods (`mask`, `redact`, `pseudonymize`, `hash`, `generalize`) and `params` answer `422`. History entries and jobs saved under the older name `encrypt` are read as `fernet`.

## Process and encrypt

```bash
curl -X POST http://localhost:8000/api/v1/files/FILE_ID/process-encrypt \
  -H "Content-Type: application/json" -d '{}'
```

An empty body applies the suggested policy, which encrypts every detected column except department and gender. The upload is deleted once the job succeeds. Response:

```json
{
  "job_id": "…",
  "status": "completed",
  "rows_processed": 3,
  "format": "csv",
  "risk_before": { "score": 95, "level": "critical", "columns": [], "drivers": [] },
  "risk_after": { "score": 15, "level": "low", "columns": [], "drivers": [] },
  "policy_applied": [],
  "protected_preview": { "columns": [], "rows": [] },
  "encrypted_columns": ["name", "cnic", "phone", "email", "age", "city", "salary"],
  "keys": [{ "algorithm": "fernet", "key_id": "0123456789ab" }],
  "key_saved": true,
  "downloads": {
    "protected": { "url": "/api/v1/jobs/…/protected", "filename": "sample.encrypted.csv", "size_bytes": 1900 },
    "key": { "url": "/api/v1/jobs/…/key", "filename": "sample.key", "size_bytes": 202 },
    "audit": { "url": "/api/v1/jobs/…/audit", "filename": "sample.audit.json", "size_bytes": 4700 }
  },
  "file_expires_at": "2026-11-01T11:00:00+00:00"
}
```

The protected file has the upload's format (`.xls` becomes `.xlsx`). Each non-empty cell of an encrypted column is `<prefix>.<key_id>.<payload>`, for example `PG1.cbeba67fb866.gAAAAAB…` or `PGV.0abb4372cad5.Pq7hNr SMBL`; every other column is unchanged. Each cipher used in the job gets one random key, listed in `keys` in the order fernet, rsa, saes, vigenere, monoalphabetic. When no column is encrypted, `keys` is empty, `key_saved` is `false` and `downloads.key` is `null`.

The `.key` file is JSON and holds every key of the job:

```json
{
  "format": "privacyguard-keys",
  "version": 1,
  "keys": [
    { "algorithm": "fernet", "key_id": "cbeba67fb866", "key": "8sPv…U-s=" },
    { "algorithm": "rsa", "key_id": "6a1f0c9e2b47", "key": "-----BEGIN PRIVATE KEY-----\n…" },
    { "algorithm": "saes", "key_id": "e04abc9e884d", "key": "3e7d" },
    { "algorithm": "vigenere", "key_id": "0abb4372cad5", "key": "P2dzqRIpliUs3avX" },
    { "algorithm": "monoalphabetic", "key_id": "0c0504fc4bc6", "key": "Nx32hb9g…FlV" }
  ]
}
```

## Jobs

```bash
curl http://localhost:8000/api/v1/jobs/JOB_ID                 # status, risk, key ids and expiry
curl -OJ http://localhost:8000/api/v1/jobs/JOB_ID/protected   # same format as the upload
curl -OJ http://localhost:8000/api/v1/jobs/JOB_ID/key         # .key JSON, while the files exist
curl -OJ http://localhost:8000/api/v1/jobs/JOB_ID/audit       # audit JSON
curl -X DELETE http://localhost:8000/api/v1/jobs/JOB_ID       # purge the files; the saved key stays
```

Downloads send `Content-Disposition: attachment`, `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

## Decrypt

```bash
curl -F "file=@sample.encrypted.csv" -F "key_file=@sample.key" http://localhost:8000/api/v1/decrypt
curl -F "file=@sample.encrypted.csv" -F "key=PASTED_KEY_TEXT" http://localhost:8000/api/v1/decrypt
curl -F "file=@sample.encrypted.csv" -F "use_saved_key=true" \
  -H "Authorization: Bearer UNLOCK_TOKEN" http://localhost:8000/api/v1/decrypt
```

The file can be `.csv`, `.tsv`, `.txt`, `.xlsx` or `.xls`, up to `PG_MAX_DECRYPT_MB`. The key can be the whole `.key` file, or a single key on its own (a Fernet key, an RSA private key in PEM, four hex digits for S-AES, a 16-character Vigenère key or a 62-character substitution alphabet), up to 1 MiB. Each token names its key id and cipher, and a key only opens tokens of its own cipher. With `use_saved_key=true` the keys whose ids appear in the file's tokens are taken from the key history, which needs an unlocked session. Response:

```json
{
  "job_id": "…",
  "filename": "sample.decrypted.csv",
  "format": "csv",
  "row_count": 3,
  "columns": ["name", "cnic", "department"],
  "decrypted_columns": ["name", "cnic"],
  "decrypted_cells": 6,
  "preview": { "columns": ["name", "cnic", "department"], "rows": [["Ayesha Khan", "35202-1234567-1", "AI"]] },
  "expires_at": "2026-11-01T11:00:00+00:00",
  "download": { "url": "/api/v1/jobs/…/decrypted", "filename": "sample.decrypted.csv", "size_bytes": null }
}
```

Encrypted cells get their original values back and every other cell is kept as it is. `GET /api/v1/jobs/{job_id}/decrypted` works once; a second request answers `410`.

## Key history and unlock

These routes exist only when `PG_HOSTED` is off; a hosted build keeps the history in the browser. The key history needs an unlocked session. Unlocking returns `{ "token": "…", "expires_at": "…" }`; send the token as `Authorization: Bearer TOKEN`. Sessions last `PG_UNLOCK_MINUTES` and are kept in memory.

| Method and path | Purpose |
|---|---|
| `GET /api/v1/vault` | `configured`, number of `passkeys`, whether a `password` is set, and whether this token is `unlocked` |
| `POST /api/v1/vault/passkeys/options` | Start adding a device lock. Body `{"platform_only": true}` asks for this device's built-in lock |
| `POST /api/v1/vault/passkeys` | Finish adding it with `challenge_id`, the browser's `credential` JSON and an optional `label` |
| `POST /api/v1/vault/unlock/options` | Start a device unlock |
| `POST /api/v1/vault/unlock` | Finish it with `challenge_id` and `credential` |
| `POST /api/v1/vault/password` | Set or change the fallback password (8 to 128 characters) |
| `POST /api/v1/vault/unlock/password` | Unlock with the password |
| `POST /api/v1/vault/lock` | End the session now |
| `GET /api/v1/history` | Every encryption: names, format, size, encrypted columns, cipher per column, `keys` (cipher and key id), risk and `key_url` |
| `GET /api/v1/history/{entry_id}/key` | Download the saved `.key` file with every key of that encryption |
| `DELETE /api/v1/history/{entry_id}` | Delete a saved key for good |

The first device or password can be set up without a session. After that, adding a device or changing the password needs one. Device checks always require user verification (PIN, fingerprint, face or pattern) and only work on pages served from `localhost`.

## Audit report

`schema_version: 3`. It holds the job id, creation time, app version, source file facts, detected columns with masked samples, risk before and after with the top drivers, the cipher applied per column, the encryption facts (each key's cipher, a one-line description and its key id, the encrypted columns, and whether the keys were saved to the history), the output facts (file name, format, SHA-256 and expiry) and the number of generated cells that were neutralized against formulas. It never holds a cell value or a key.
