# Security model

PrivacyGuard is a **single-user, local tool**. It has no login and no accounts; only the key history is behind a device lock or a password. It is designed to be run on your own computer, bound to `127.0.0.1`, by one person at a time.

## What it protects

| Asset | How it is protected |
|---|---|
| Encrypted columns in transit to the recipient | One token per cell. Fernet (AES-128-CBC with HMAC-SHA256, random IV, the default) detects any change and encrypts equal values differently. RSA cells use hybrid encryption: a random AES-256-GCM key per batch, wrapped with RSA-2048 OAEP (SHA-256), so a changed cell fails its GCM tag |
| Columns under a teaching cipher | S-AES, Vigenère and monoalphabetic substitution are reversible with their key but weak: S-AES has 65,536 keys, and the two classical ciphers keep equal values equal and leak letter frequencies. The interface and the audit label them, and the risk score counts them as half exposed or more |
| Raw values on this computer | The uploaded original is deleted as soon as the job succeeds. Only the protected file, an audit without values and the wrapped key are kept |
| Keys | One fresh random key per cipher per job, from `secrets` and `cryptography` (RSA keys are 2048-bit with e = 65537). All of a job's keys travel in one JSON `.key` file. Kept for good in the key history, each wrapped with Fernet under a master key in `storage/vault/master.key` (0600). Never logged, never in an error, never in the audit or a JSON response. For large Fernet and RSA columns a key is passed to the app's own local worker processes through operating-system pipes and is never written to disk |
| Saved keys | Released only to an unlocked session: a WebAuthn check with user verification (Windows Hello, a phone or Mac lock, a security key) or the fallback password. Sessions last 10 minutes, live in memory, and end as soon as you leave the History or Decrypt page. Until a lock exists, PrivacyGuard asks for one on every visit |
| The audit report | Holds masked samples and counts only. A test scans every audit for any value from the input |
| The host | Strict upload checks, no execution of uploaded content, safe file names, hardened responses |

## Controls

**Network.** The backend binds to `127.0.0.1` by default. CORS allows only the origins in `PG_CORS_ORIGINS` (no wildcard). The runtime makes no outbound requests: fonts are self-hosted, Swagger UI is bundled, and the `tldextract` suffix list is read from its bundled snapshot. The test suite runs the whole pipeline with outbound connections blocked and fails on any name lookup.

**Uploads.**
- Extension and content signature must agree (`.xlsx` is a ZIP, `.xls` is an OLE2 file, CSV, TSV and TXT must decode as text). `.xlsm` and workbooks that contain macros are refused.
- Size is capped by `PG_MAX_UPLOAD_MB`, enforced by a body-size limit before the form is parsed and again while reading. Row (`PG_MAX_ROWS`) and column (200) limits apply.
- The total uncompressed size of `.xlsx` members is capped, which blocks zip bombs.
- Files are stored under generated ids. The original name is sanitized to an allow-list of characters, so path traversal is not possible. Ids from URLs are checked against `^[0-9a-f]{32}$` before any path is built.

**Output.**
- Every value PrivacyGuard writes is a token that starts with `PG`, so it can never be read as a formula. Untouched columns and decrypted values are written exactly, so a formula that was already in your own file stays in it. The formula guard and the audit's counter remain for any future method that writes other values.
- Downloads send `Content-Disposition: attachment`, `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

**Responses and logs.**
- Errors use one envelope with fixed messages and a request id. They never echo user content.
- Logs are structured JSON through a redaction filter (CNIC, phone, email, keys and tokens) and contain no request bodies or form fields. Exceptions are logged by type only.
- Tests run the whole flow and then search logs, error bodies and audit files for every input value and for the key.

**Decryption.** Each token names its cipher and key id, and a key only opens tokens of its own cipher. A wrong key, a malformed key and a tampered Fernet or RSA token all return the same `decryption_failed` response. The teaching ciphers have no integrity check: a changed S-AES, Vigenère or monoalphabetic payload can decrypt to different text without an error. A file with no PrivacyGuard tokens answers `nothing_to_decrypt`. Decryption files go through the same upload checks, capped by `PG_MAX_DECRYPT_MB`.

**Key history unlock.**
- WebAuthn registration asks for a platform authenticator with `userVerification: required`; the server rejects any response without the user-verified flag, from another origin or RP ID, for an unknown credential, or with a signature counter that went backwards.
- Challenges are random, single use and expire after 3 minutes.
- The fallback password is hashed with scrypt (N=2^15, r=8, p=1) and a random salt. Five wrong passwords in 5 minutes block password unlock until the window passes.
- The first device or password can be set without a session; after that, adding a device or changing the password needs an unlocked session.
- Unlock tokens are random bearer tokens, stored on the server only as SHA-256 digests, sent in the `Authorization` header and kept in browser memory only. A restart, a reload or leaving the History or Decrypt page locks the history; leaving also ends the session on the server.

**Installed app.** The service worker caches only the app shell (the page, scripts, styles, icons and manifest). It never touches `/api`, `/health` or `/docs`, so no file, key, preview or history entry is stored by it. It is registered only in production builds.

**Expiry.** Uploads and job files are deleted automatically (120 minutes by default), at startup and every minute. Jobs can be purged immediately. Keys in the history stay until you delete them.

**Hosted mode.** With `PG_HOSTED=true` (see [DEPLOY.md](DEPLOY.md)) files reach the server over HTTPS, and a job's keys are deleted with the job. Each browser keeps its own history in IndexedDB: entries are sealed with AES-256-GCM keys wrapped to a vault RSA-OAEP 3072 key, whose private key is sealed by a password (PBKDF2-SHA256, 600,000 iterations) or a device lock (WebAuthn PRF and HKDF-SHA256). Browser storage alone reveals no key, file name or column. Anyone with the link can use the server, the page's Content-Security-Policy allows connections only to itself and the API, and the backend is reachable only through Caddy.

**Rate limiting.** Upload, decrypt, unlock and history routes are limited per client address (60 per minute by default). The local setup does not trust forwarding headers; the hosted setup trusts them from Caddy only.

## What it does not protect

- **Other people on your network.** There is no authentication. Do not expose the port. The Docker setup publishes only `127.0.0.1:8080`.
- **A compromised computer.** Malware, a shared account or a keylogger can read files, keys and memory.
- **Anyone who can read `storage/`.** The master key sits next to the wrapped keys, so file access is enough to unwrap them. The device lock protects the history from someone at the browser, not from someone at the disk.
- **Anyone who has both the protected file and its `.key` file.** Send them through different channels.
- **Moving tokens between rows.** Tokens are not bound to their row or column, so someone who can edit the file could swap encrypted cells without breaking decryption. Compare the file's SHA-256 with the audit report to detect any change.
- **Attacks on the teaching ciphers.** S-AES falls to trying all 65,536 keys. Vigenère and monoalphabetic substitution keep equal values equal and keep spaces and symbols, so frequency analysis and known values break them. Use Fernet or RSA for anything real.
- **Columns you keep.** Kept columns are in clear. Combinations of quasi-identifiers (age, city, department) can still point to a person, especially in small datasets.
- **Detection mistakes.** Detection is heuristic. Always review the detected columns and the protected preview before sharing.
- **Non-repudiation.** Fernet and the teaching ciphers are symmetric, and RSA is used here to encrypt, not to sign. Anyone holding the key file could have created the file, so it proves nothing about who did.
- **Disk forensics.** Deleted files are removed with the operating system's normal delete, not overwritten.

## Threat scenarios

| Scenario | Result |
|---|---|
| Someone intercepts the protected file | Fernet and RSA columns are unreadable without the key, and tampering with their tokens is detected. Teaching-cipher columns can be broken. Kept columns are as you left them |
| Someone at the browser opens the History page | Locked until the device lock or the password confirms it is you, and locked again once you leave the page |
| Someone replays a captured unlock response | The challenge was single use, so the replay fails |
| Someone intercepts the key but not the file | Nothing to decrypt |
| A recipient uploads a hostile spreadsheet | Rejected by signature, size and macro checks. Nothing in it is executed |
| A request targets `../../etc/passwd` as an id | The id format check fails before any path is built |
| A decryption oracle probe (many wrong keys) | Rate limited, and every failure is identical in status, code and text |
| The audit report is posted publicly | It holds masked samples, counts and key ids, no values or keys |
| Logs are attached to a bug report | They contain request ids, paths and timings only |

## Reporting a vulnerability

See [SECURITY.md](../SECURITY.md).
