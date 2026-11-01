# Security model

PrivacyGuard is a **single-user, local tool**. It has no login and no accounts. It is designed to be run on your own computer, bound to `127.0.0.1`, by one person at a time.

## What it protects

| Asset | How it is protected |
|---|---|
| The protected dataset in transit to the recipient | Fernet authenticated encryption (AES-128-CBC with HMAC-SHA256). Any change to the file makes decryption fail |
| Identities inside the shared data | Masking, redaction, pseudonymization, salted hashing and generalization before encryption |
| Raw values on this computer | The uploaded original is deleted as soon as the job succeeds. Only the encrypted file, the key and an audit without values are kept |
| Keys | Generated fresh for every job with `Fernet.generate_key()`. Stored only in `storage/keys/`, never logged, never in an error, never in the audit. They expire after 60 minutes by default |
| The audit report | Holds masked samples and counts only. A test scans every audit for any value from the input |
| The host | Strict upload checks, no execution of uploaded content, safe file names, hardened responses |

## Controls

**Network.** The backend binds to `127.0.0.1` by default. CORS allows only the origins in `PG_CORS_ORIGINS` (no wildcard). The runtime makes no outbound requests: fonts are self-hosted, Swagger UI is bundled, and the `tldextract` suffix list is read from its bundled snapshot. The test suite runs the whole pipeline with outbound connections blocked and fails on any name lookup.

**Uploads.**
- Extension and content signature must agree (`.xlsx` is a ZIP, `.xls` is an OLE2 file, CSV must decode as text). `.xlsm` and workbooks that contain macros are refused.
- Size is capped by `PG_MAX_UPLOAD_MB`, enforced by a body-size limit before the form is parsed and again while reading. Row (`PG_MAX_ROWS`) and column (200) limits apply.
- The total uncompressed size of `.xlsx` members is capped, which blocks zip bombs.
- Files are stored under generated ids. The original name is sanitized to an allow-list of characters, so path traversal is not possible. Ids from URLs are checked against `^[0-9a-f]{32}$` before any path is built.

**Output.**
- CSV cells that start with `=`, `+`, `-`, `@`, a tab or a carriage return get a leading apostrophe, and `.xlsx` cells are forced to strings. The audit counts how many were neutralized.
- Downloads send `Content-Disposition: attachment`, `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

**Responses and logs.**
- Errors use one envelope with fixed messages and a request id. They never echo user content.
- Logs are structured JSON through a redaction filter (CNIC, phone, email, keys and tokens) and contain no request bodies or form fields. Exceptions are logged by type only.
- Tests run the whole flow and then search logs, error bodies and audit files for every input value and for the key.

**Decryption.** Wrong key, tampered file, truncated file, wrong file type and a malformed key all return the same `decryption_failed` response. Decompression is capped, which blocks decompression bombs.

**Expiry.** Keys and files are deleted automatically (60 and 120 minutes by default), at startup and every minute. Jobs can be purged immediately.

**Rate limiting.** Upload and decrypt are limited per client address (60 per minute by default), without trusting forwarding headers.

## What it does not protect

- **Other people on your network.** There is no authentication. Do not expose the port. The Docker setup publishes only `127.0.0.1:8080`.
- **A compromised computer.** Malware, a shared account or a keylogger can read files, keys and memory.
- **Anyone who has both the `.pguard` file and the `.key` file.** Send them through different channels.
- **Re-identification of generalized data.** Masking and generalization lower risk but are not k-anonymity or differential privacy. Combinations of quasi-identifiers (age band, city, department) can still point to a person, especially in small datasets.
- **Detection mistakes.** Detection is heuristic. Always review the detected columns and the protected preview before sharing.
- **Non-repudiation.** Fernet is symmetric. Anyone holding the key could have created the file, so it proves nothing about who did.
- **Disk forensics.** Deleted files are removed with the operating system's normal delete, not overwritten.

## Threat scenarios

| Scenario | Result |
|---|---|
| Someone intercepts the `.pguard` file | Unreadable without the key. Any tampering is detected |
| Someone intercepts the key but not the file | Nothing to decrypt |
| A recipient uploads a hostile spreadsheet | Rejected by signature, size and macro checks. Formulas in output are neutralized |
| A request targets `../../etc/passwd` as an id | The id format check fails before any path is built |
| A decryption oracle probe (many wrong keys) | Rate limited, and every failure is identical in status, code and text |
| The audit report is posted publicly | It holds masked samples and counts, no values, keys or salts |
| Logs are attached to a bug report | They contain request ids, paths and timings only |

## Reporting a vulnerability

See [SECURITY.md](../SECURITY.md).
