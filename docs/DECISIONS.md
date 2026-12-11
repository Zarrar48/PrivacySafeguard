# Decisions

Each entry records the decision, the alternatives considered and the reason.

## D-001: Repository and folder name

- **Decision:** Keep the working folder `PrivacySafeguard` and use the real `origin` (`Zarrar48/PrivacySafeguard`) in README links and badges. The product name stays PrivacyGuard.
- **Alternatives:** Rename the folder to `privacyguard`; keep the `OWNER/privacyguard` placeholders.
- **Reason:** The remote already exists, so the placeholders can be resolved now and clone instructions stay accurate.

## D-002: TypeScript 6.0.3 instead of 7.0.2

- **Decision:** Pin `typescript` 6.0.3.
- **Alternatives:** TypeScript 7.0.2 (latest stable); `--legacy-peer-deps`.
- **Reason:** `typescript-eslint` 8.72.1 declares the peer range `>=4.8.4 <6.1.0`. TypeScript 7 would break linting, which Section 3 of the build prompt names as the reason to use the newest compatible release.

## D-003: react-router-dom 7.18.5

- **Decision:** Pin `react-router-dom` 7.18.5.
- **Alternatives:** `react-router` 8.5.1 (latest on the registry).
- **Reason:** The build prompt specifies the v7 line, and v7 still ships the `react-router-dom` entry point.

## D-004: ESLint 10 with a peer override for jsx-a11y

- **Decision:** Pin `eslint` 10.14.0 and override the peer range of `eslint-plugin-jsx-a11y` 6.10.2 (declares up to ESLint 9) to the installed ESLint.
- **Alternatives:** ESLint 9.39.5; `--legacy-peer-deps`.
- **Reason:** Keeps the prompt's pinned ESLint. The override is revisited in Phase 6 and replaced by ESLint 9 if any a11y rule fails at runtime.

## D-005: Node 24 on the development machine

- **Decision:** `.nvmrc` says `26` and `engines.node` is `>=24`. Development and verification here ran on Node 24.
- **Alternatives:** Install Node 26 locally.
- **Reason:** The prompt explicitly allows `>=24`. CI uses Node 26.

## D-006: `presidio-anonymizer` is not installed

- **Decision:** Install `presidio-analyzer` only.
- **Alternatives:** Also install `presidio-anonymizer`.
- **Reason:** All five protection techniques are implemented in the pure domain layer, so the anonymizer would be an unused dependency with its own attack surface.

## D-007: Root `package.json` has no dependencies

- **Decision:** Root scripts and repository checks use only Node built-ins and delegate to `backend/.venv` and `frontend/`.
- **Alternatives:** A root workspace with shared dev dependencies.
- **Reason:** `npm run setup` must work before anything else is installed, on Windows, macOS and Linux.

## D-008: Domain errors live in the domain layer

- **Decision:** `DomainError` and its subclasses are defined in `app/domain/errors.py` and carry a stable code. `app/core` only builds the error envelope.
- **Alternatives:** Base error classes in `app/core`.
- **Reason:** The domain must not import `core`, and services need to raise domain errors without touching infrastructure or the API.

## D-010: Fuzzy NLP types need header agreement

- **Decision:** `PERSON`, `LOCATION` and `DATE_TIME` evidence from spaCy is ignored when the header carries a hint for a different kind of field. Pattern-based types (`PK_CNIC`, `PK_PHONE`, `EMAIL_ADDRESS`, `PHONE_NUMBER`) are always trusted.
- **Alternatives:** Trust every Presidio result; down-weight fuzzy results.
- **Reason:** `en_core_web_sm` labels single tokens unpredictably (`Sargodha` came back as `PERSON`, `AI` as `LOCATION`). A `city` or `department` column must not be pseudonymized as names.

## D-011: Detection sampling and cost control

- **Decision:** Columns are sampled with an even stride (default 1000 values), duplicates are analysed once, at most 150 unique values and 300 characters each reach spaCy, and columns already resolved by deterministic rules (age, salary, date of birth, city, gender) skip spaCy.
- **Alternatives:** Analyse every sampled value; random sampling.
- **Reason:** Keeps analysis of a 100k-row file in seconds, and stays deterministic between runs.

## D-012: CSV parsing is strict about extra fields

- **Decision:** `pandas.read_csv` runs with `index_col=False` and `ParserWarning` raised as an error, so rows wider than the header are rejected as `invalid_file`. Short rows are padded with empty cells.
- **Alternatives:** Let pandas infer an implicit index.
- **Reason:** Without this a wide first data row silently turns leading columns into an index and drops data.

## D-013: xlrd stays for `.xls`

- **Decision:** Keep `xlrd` 2.0.2 as pinned. Pandas 3 emits a deprecation warning for the engine.
- **Alternatives:** `python-calamine`.
- **Reason:** The build prompt pins xlrd and it still works. Switching engines is a one-line change when pandas removes xlrd.

## D-014: Line endings

- **Decision:** `.gitattributes` forces `eol=lf` for text files.
- **Alternatives:** Keep `text=auto` and rely on each developer's `core.autocrlf`.
- **Reason:** Prettier, ruff and the repository checks give identical results on Windows, macOS and Linux.

## D-015: Extra entity weights

- **Decision:** `DATE_TIME` uses sensitivity 0.30 alongside the prompt's extensions (`LOCATION` 0.40, `GENDER` 0.30, `SENSITIVE_ATTRIBUTE` 0.65).
- **Alternatives:** Treat unlabelled dates like exact dates of birth (0.70).
- **Reason:** A generic timestamp column identifies a person far less than a date of birth.

## D-016: Masked phone numbers get a leading apostrophe in CSV

- **Decision:** The formula-injection guard from the build prompt is applied to every output cell, so the default mask `+92 3** *******` is written to CSV as `'+92 3** *******`. Excel output stores the same cell as a string with no apostrophe. The audit counts these cells.
- **Alternatives:** Exempt masked phone numbers; mask phones without the leading `+`.
- **Reason:** A cell starting with `+` is a formula to Excel and LibreOffice. Skipping the guard for one entity would reintroduce the risk the guard exists for.
- **Update:** D-031 narrows the guard to cells PrivacyGuard generates. Masked phones still get the apostrophe; untouched columns no longer do.

## D-017: Expired items leave tombstones for 24 hours

- **Decision:** When an upload or job expires, its data and key are deleted at once but a small metadata record stays for 24 hours so the API can answer `410 expired`. After that the record is removed and the id answers `404`.
- **Alternatives:** Delete everything immediately (always `404`); keep records forever.
- **Reason:** The build prompt requires `410` for expired items, and a bounded tombstone keeps `storage/` from growing.
- **Update:** Since D-032 the sweeper no longer deletes keys. Expired jobs lose their files; their keys stay in the key history.

## D-018: Processing consumes the upload

- **Decision:** `process-encrypt` deletes the uploaded original after the outputs are stored. A second call with the same `file_id` answers `404`. A failed call leaves the upload in place so it can be retried.
- **Alternatives:** Keep the original until it expires.
- **Reason:** The build prompt requires the original to be deleted immediately after processing.

## D-019: Decrypted downloads are single use

- **Decision:** `GET /jobs/{id}/decrypted` deletes the restored file as it serves it. A second request answers `410`.
- **Alternatives:** Keep it until the file TTL.
- **Reason:** The build prompt asks for a one-time download of the decrypted dataset.

## D-020: Swagger UI is vendored

- **Decision:** `swagger-ui-dist` 5.34.1 (Apache-2.0) is copied into `backend/app/api/static/vendor/swagger/` and `/docs` is served from `/docs-assets`. ReDoc is disabled.
- **Alternatives:** FastAPI's default page, which loads Swagger UI from jsDelivr; a PyPI wrapper package.
- **Reason:** The local-only rule forbids runtime CDN requests, and the browser would make them when you open `/docs`. Vendored files are skipped by the repository checks.

## D-021: Request limits

- **Decision:** A body-size middleware rejects requests larger than `PG_MAX_UPLOAD_MB` plus 1 MiB of multipart overhead, using the declared `Content-Length` when present and counting bytes otherwise. A per-client sliding window (`PG_RATE_LIMIT_PER_MINUTE`, default 60) limits `upload` and `decrypt` only, keyed by the socket address and never by `X-Forwarded-For`.
- **Alternatives:** Rely on the in-route size check; trust proxy headers.
- **Reason:** The route check alone runs after the body is already buffered. Forwarded headers are spoofable and this is a single-user tool.
- **Update:** The body limit is now the larger of `PG_MAX_UPLOAD_MB` and `PG_MAX_DECRYPT_MB` (D-032) plus 1 MiB, and the window also covers the unlock and history routes (D-035).

## D-009: Network lock in the test suite

- **Decision:** pytest runs with `--allow-hosts=127.0.0.1,::1`, and a fixture records any non-loopback connection attempt and fails the run.
- **Alternatives:** `--disable-socket` with `--allow-unix-socket`.
- **Reason:** On Windows the asyncio event loop uses a loopback socket pair, so a total socket ban breaks `TestClient`. Restricting hosts keeps the guarantee that nothing leaves the machine.

## D-022: Docker layout

- **Decision:** Two images. `backend/Dockerfile` runs uvicorn on port 8000 inside the container. `frontend/Dockerfile` builds the app and serves it from nginx on port 8080, proxying `/api`, `/health`, `/docs`, `/docs-assets` and `/openapi.json` like the Vite dev server. `compose.yaml` publishes only `127.0.0.1:8080`. The backend joins an `internal` network only, so it has no route to the internet, and the frontend also joins a normal network so its port can be published.
- **Alternatives:** One image that serves the built frontend from FastAPI; publishing the backend port too.
- **Reason:** It keeps the same single-origin layout as development, so no CORS is involved, and makes the no-network rule a property of the network rather than a promise of the code. Inside its container the backend has to listen on `0.0.0.0` to be reachable from nginx, which is safe because the internal network is the only one it is on.

## D-023: Base images

- **Decision:** `python:3.13.18-slim-trixie` for the backend, `node:26.14.0-trixie-slim` to build the frontend and `nginx:1.30.8-alpine` to serve it.
- **Alternatives:** Floating tags such as `python:3.13-slim`; Alpine for the Node build stage; the nginx mainline line (1.31).
- **Reason:** Exact tags follow the pinning rule. The Node stage uses glibc because `package-lock.json` records the `linux-x64-gnu` native bindings of rolldown, lightningcss and the Tailwind oxide engine. nginx 1.30 is the current stable line, which is the closest thing nginx has to an LTS.

## D-024: Container hardening and data on disk

- **Decision:** Both containers run as non-root users on read-only root file systems with every capability dropped and `no-new-privileges`. `/tmp` is a `tmpfs`, nginx streams request and response bodies (`proxy_request_buffering off`, `proxy_buffering off`) and keeps no access log, and uvicorn runs with `--no-access-log` because the app's own access log already records method, path, status and time without query strings. Storage lives in the named `storage` volume.
- **Alternatives:** A `tmpfs` for storage too; nginx and uvicorn access logs on.
- **Reason:** Uploaded files and decrypted datasets must not land in nginx temp files or in logs. A named volume keeps jobs across a container restart within their lifetime, the sweeper still deletes them on time, and `docker compose down -v` removes everything at once.

## D-025: Forwarding headers and rate limits behind nginx

- **Decision:** nginx removes `Forwarded`, `X-Forwarded-*` and `X-Real-IP` before proxying, and uvicorn runs with `--no-proxy-headers`. Behind nginx every request comes from the nginx container, so upload and decrypt share one rate-limit window.
- **Alternatives:** Pass the client address in `X-Forwarded-For` and trust it from the nginx container.
- **Reason:** D-021 keys the limiter by socket address and never trusts forwarding headers. The service is single-user and bound to `127.0.0.1`, so one shared window loses nothing.

## D-026: nginx body limit

- **Decision:** `client_max_body_size 11m`, which is `PG_MAX_UPLOAD_MB` (10) plus the 1 MiB multipart allowance of D-021. Larger bodies get the same `file_too_large` JSON envelope as the backend, built by nginx with its own request id. Raising `PG_MAX_UPLOAD_MB` in `compose.yaml` means raising this value too.
- **Alternatives:** No limit in nginx and rely on the backend; nginx's default HTML error page.
- **Reason:** nginx rejects an oversized body before streaming any of it, and the frontend can still show the backend's fixed message.
- **Update:** `location = /api/v1/decrypt` allows 41m, which is `PG_MAX_DECRYPT_MB` (40) plus the same allowance (D-032).
- **Update:** The limits are now 201m and 1025m for the defaults of 200 and 1024 MB, and proxy timeouts are 600 s (D-052).

## D-027: CI runs every local gate plus end-to-end and Docker

- **Decision:** CI enforces the 80% overall and 90% `domain` and `services` coverage thresholds, runs the contrast check, runs the Playwright suite against the real backend and the built frontend, and builds and smoke-tests the Docker setup (health, the security headers, an upload, an oversized upload and the backend having no route out).
- **Alternatives:** Keep end-to-end and Docker checks manual.
- **Reason:** CI should fail on anything `npm run check` would fail on, and the Docker files cannot be checked on a machine without Docker.

## D-028: Encrypt is a protection method and the default

Superseded by D-036: encryption is now the only kind of protection, under five cipher names.

- **Decision:** `encrypt` sits next to keep, mask, redact, pseudonymize, hash and generalize. The suggested policy encrypts every detected column except `DEPARTMENT` and `GENDER`, which stay as they are. The Recommended preset follows the suggestion; a new Anonymize preset keeps the earlier one-way defaults (mask IDs and phones, pseudonymize names, hash emails, generalize the rest).
- **Alternatives:** Keep the one-way defaults and encrypt the whole protected file (the old `.pguard` container); offer encryption only as an opt-in.
- **Reason:** The owner asked for files that keep their format with only the chosen columns encrypted, and for decryption that brings the original values back.

## D-029: One Fernet token per cell

- **Decision:** Each non-empty cell of an encrypted column becomes `PG1.<key id>.<Fernet token>`. The key id is the first 12 hex digits of HMAC-SHA256(key, `privacyguard key id v1`), so a file names its key without revealing it. Empty and whitespace-only cells stay as they are. Fernet's random IV makes equal values encrypt differently. The risk model scores encrypted columns with exposure 0.05.
- **Alternatives:** Deterministic encryption so equal values match; binding each token to its row and column; encrypting the whole column as one blob.
- **Reason:** Random tokens leak no equality. Per-cell tokens keep rows and the file layout intact. Known limitation: tokens are not bound to their position, so someone with write access could swap encrypted cells between rows without breaking decryption. The audit's SHA-256 of the output detects any change to the file.

## D-030: Output keeps the input format

- **Decision:** CSV, TSV and TXT are written back with the delimiter that was detected on upload (`,`, `;`, tab or `|`); only CSV gets a UTF-8 BOM. An `.xlsx` upload is edited in place with openpyxl, so other sheets, styles, number formats and cell types survive. If the sheet does not line up with the parsed rows (merged cells, stray rows), the writer falls back to a fresh workbook. `.xls` is written as `.xlsx`. Decrypted workbook cells get their type back: plain integers, decimals and timestamps become numbers and dates again, while leading zeros, long digit runs and anything ambiguous stay text.
- **Alternatives:** Always write CSV; always rebuild the workbook from the parsed table.
- **Reason:** The owner wants every column that is not encrypted to stay exactly as it was, in the same kind of file.

## D-031: Formula guard only covers generated values

Since D-036 every written value is a `PG` token, so the guard has nothing to neutralize and the audit's counter stays at 0.

- **Decision:** The leading-apostrophe guard (D-016) now applies to columns PrivacyGuard rewrites with mask, redact, pseudonymize, hash or generalize. Columns left as they are, encrypted tokens and decrypted values are written exactly. Headers are never changed.
- **Alternatives:** Keep guarding every cell.
- **Reason:** Guarding untouched cells changed data the owner asked to keep. Tokens start with `PG1.` and cannot be formulas, and decrypted values are the owner's own data, returned as they were.

## D-032: `.pguard` and the key timer are removed

- **Decision:** There is no `.pguard` container and no key expiry. The job's protected file and audit report still expire after `PG_FILE_TTL_MINUTES` (120). The key is permanent in the key history (D-033) and is downloadable from the job for as long as the job's files exist. Decryption accepts `.csv`, `.tsv`, `.txt`, `.xlsx` and `.xls` up to `PG_MAX_DECRYPT_MB` (40), because encrypted cells are longer than the originals.
- **Alternatives:** Keep `.pguard` as a second output; keep a one-hour key with an opt-in to save it.
- **Reason:** The owner asked for lifetime keys, a history of encryptions, and decryption from ordinary spreadsheet and text files.
- **Update:** `PG_MAX_DECRYPT_MB` is now 1024 (D-052).

## D-033: Key history in SQLite with a wrapped master key

- **Decision:** `storage/vault/vault.sqlite3` holds one row per encryption: names, format, size, encrypted columns, methods, risk before and after, and the key. Keys are wrapped with Fernet under a master key in `storage/vault/master.key`, created on first use with permissions 0600. Deleting a history entry deletes its key.
- **Alternatives:** The OS keyring (DPAPI, Keychain, Secret Service); a key derived from the unlock password.
- **Reason:** The OS keyring is not reachable from the read-only Docker container and differs per OS. Device unlock has no secret to derive a key from. Known limitation: anyone who can read `storage/` can unwrap the keys. The unlock gate protects against someone at the browser, not against someone with disk access, and `SECURITY_MODEL.md` says so.

## D-034: Device unlock with WebAuthn, password as fallback

- **Decision:** Saved keys are behind a WebAuthn user-verification check: Windows Hello PIN, face or fingerprint on Windows; the screen lock on Android; Face ID, Touch ID or the passcode on Apple devices. Registration asks for a platform authenticator with `userVerification: required`. The browser says whether one exists (`isUserVerifyingPlatformAuthenticatorAvailable`), and the user agent only picks the wording. A security key or phone can be used instead, and a PrivacyGuard password (scrypt, N=2^15, r=8, p=1) covers browsers without either. Verification uses `webauthn` 3.0.1 with RP ID `localhost` and the dev, preview and Docker origins on `localhost`.
- **Alternatives:** Ask the user which OS they use; call OS unlock APIs from a native helper; a PIN stored by PrivacyGuard only.
- **Reason:** A web page cannot call the OS lock screen directly; WebAuthn is the standard way to ask the platform to verify the user, and it works the same on Windows, Android, iOS, macOS, ChromeOS and Linux. Passkeys are bound to `localhost`, so the page shows a link to switch when it is opened on `127.0.0.1`.

## D-035: Unlock sessions and setup rules

- **Decision:** The first device or password can be set up without a session (trust on first use). After that, adding a device or changing the password needs an unlocked session. A successful check returns a random bearer token valid for `PG_UNLOCK_MINUTES` (10); the server keeps only its SHA-256 digest, in memory, so a restart locks everything. Challenges are single use, expire after 3 minutes, and at most 32 are pending. Five wrong passwords in 5 minutes block password unlock until the window passes. The frontend keeps the token in a memory-only Zustand store inside the unlock feature, separate from the workflow store, so a reload locks the history and Start over does not.
- **Alternatives:** Cookies; persisting sessions; putting the token in the workflow store.
- **Reason:** A bearer header avoids CSRF on a cookie-less API. Short in-memory sessions keep the blast radius small. The token is not workflow state, which is why it is the one exception to the single-store rule.

## D-036: Only reversible ciphers; the one-way methods are removed

- **Decision:** A column is kept (`none`) or encrypted with one of `fernet`, `rsa`, `saes`, `vigenere` or `monoalphabetic`. Mask, redact, pseudonymize, hash and generalize, their parameters, the salted-hash option and the redaction text are removed, along with the Anonymize, Maximum privacy and Analytics friendly presets. The presets are now one per cipher, and the suggested policy still uses Fernet for every detected column except department and gender. The API rejects the old names with `422`; stored history and jobs that say `encrypt` are read as `fernet`, and entries that name a removed method are shown without it.
- **Alternatives:** Keep the one-way methods next to the ciphers; keep them under an advanced switch.
- **Reason:** The owner asked to keep Fernet, add monoalphabetic, polyalphabetic, Simplified AES and RSA, and remove every method that cannot be turned back into the original with a key.

## D-037: Five ciphers behind one port and one token format

- **Decision:** `domain/ports.py` defines `CellCipher` (`generate_key`, `normalize_key`, `key_id`, `seal`, `open`). Each cipher lives in `infrastructure/crypto` and `build_ciphers()` returns them by method. A cell becomes `<prefix>.<key id>.<payload>` with the prefixes `PG1` (Fernet, unchanged so older files still open), `PGR`, `PGS`, `PGV` and `PGM`. A key opens only tokens of its own cipher. One job makes one random key per cipher it uses, lazily, through `CellSealer`.
- **Alternatives:** One key for every cipher in a job; a key per column; putting the cipher name in a file header instead of in each cell.
- **Reason:** Per-cell prefixes keep files self-describing and allow mixed ciphers per file. Separate keys per cipher stop a weak cipher's key from exposing a strong one.

## D-038: RSA with OAEP, chunked, private key in the key file

- **Decision:** RSA-2048, public exponent 65537, OAEP with MGF1-SHA256 and SHA-256. Values longer than 190 bytes are split into 190-byte chunks, each encrypted separately and joined in the payload. The private key is stored as unencrypted PKCS8 PEM in the key file and in the history (wrapped like every key). Key sizes 2048, 3072 and 4096 are accepted when reading. The key id is SHA-256 over a label and the public key's DER.
- **Alternatives:** Hybrid RSA plus AES (RSA wraps a per-job AES key); textbook RSA; RSA-4096 by default.
- **Reason:** OAEP is the standard safe padding, and direct per-cell RSA shows public-key encryption plainly, which is the course point. 2048 bits keeps key generation and per-cell encryption fast enough for a spreadsheet. Hybrid encryption would hide the RSA step behind AES.

## D-039: Simplified AES in CBC mode with a random IV

- **Decision:** S-AES as in Stallings (16-bit block and key, two rounds, the S-AES S-box, GF(2⁴) with x⁴ + x + 1, round constants `0x80` and `0x30`). Values are UTF-8, padded to whole 2-byte blocks, chained in CBC mode with a random 16-bit IV, and written as lowercase hex. The key is four hex digits. Tests check the textbook vectors, the key expansion and every block for one key.
- **Alternatives:** ECB mode; a fixed IV.
- **Reason:** CBC with a random IV hides repeated values, which ECB on 16-bit blocks would expose at once. The cipher is still labelled a teaching cipher because 2¹⁶ keys can all be tried.

## D-040: Classical ciphers over letters and digits

- **Decision:** Monoalphabetic substitution and Vigenère work on the 62 characters `0-9A-Za-z`. Everything else passes through unchanged and, for Vigenère, does not use up a key character. The substitution key is a random permutation; the Vigenère key is 16 random characters and every cell starts at key position 0. Both are deterministic, so equal values encrypt equally inside one job.
- **Alternatives:** Letters only (A to Z); a random starting offset per cell; also mapping punctuation.
- **Reason:** Digits matter in this data (CNICs, phones). Keeping punctuation shows why classical ciphers leak structure, and keeping them deterministic matches the textbook versions. The risk model scores them with exposure 0.5 and 0.6, and the interface warns on every column that uses one.

## D-041: JSON key file with every key of a job

- **Decision:** The `.key` file is JSON: `{"format": "privacyguard-keys", "version": 1, "keys": [{"algorithm", "key_id", "key"}]}`, keys in the order fernet, rsa, saes, vigenere, monoalphabetic. Decryption also accepts one bare key of any cipher and the older raw Fernet key; anything else is a `decryption_failed`. The pasted-key and key-file limit is 16 KiB. The history stores keys in a new `history_keys` table (entry id, key id, cipher, wrapped key); a migration copies the single Fernet key of older rows into it. Each key gets its own exposure in the risk model: Fernet 0.05, RSA 0.05, S-AES 0.5, Vigenère 0.5, monoalphabetic 0.6.
- **Alternatives:** One file per key; a ZIP of keys; a custom text format.
- **Reason:** One file keeps the "send the key separately" rule simple even with mixed ciphers, and JSON is easy to read, check and paste.

## D-042: The history locks when you leave it, and a lock is asked for on first use

- **Decision:** Leaving `/history` or `/decrypt` for any other page clears the in-memory unlock and calls `POST /vault/lock`, so the server forgets the session too. When no lock exists, a dialog in the app's own style asks for one on every page except History, offering the device lock, a security key or phone, or a password. Skip for now (or closing the dialog) sets a flag in `sessionStorage`, so the dialog stays away for this visit and comes back on the next one (a new tab, window or app launch). Setting a lock from the dialog locks the history straight away.
- **Alternatives:** Lock only on the timer; remember a skip forever in `localStorage`; lock when the tab is hidden.
- **Reason:** The owner asked for the history to lock on leaving and for a lock prompt that comes back after a skip. `/decrypt` is included because it opens the same saved keys. `sessionStorage` is the browser's notion of one visit.

## D-043: Installable app with a hand-written service worker

- **Decision:** The existing manifest gains `id`, `display_override`, `categories` and shortcuts to Protect, Decrypt and History, and keeps the brand icons as given. `public/sw.js` precaches the page, the icons and the scripts and styles named in `index.html`; it answers navigations from the network first with the cached page as the offline fallback, serves hashed `/assets/` from the cache first, refreshes other static files in the background, and never handles `/api`, `/health`, `/docs`, `/docs-assets` or `/openapi.json`. It is registered only in production builds. The header's Install app button uses the browser's install prompt when it has one, and otherwise shows the steps for the detected device: Safari's Share sheet on iPhone and iPad, the Chrome, Samsung Internet or Firefox menu on Android, File and Add to Dock in Safari on a Mac, and the address bar or menu in Chrome and Edge. It hides once the app runs installed. The nginx CSP adds `worker-src 'self'`, and the manifest and worker are served with `no-cache`.
- **Alternatives:** `vite-plugin-pwa` with Workbox; caching API responses for offline use; registering the worker in development too.
- **Reason:** A few dozen lines need no new dependency and keep exactly what is cached in view. Caching API responses would keep files and keys in the browser, which breaks the privacy rules. A worker on the dev server would stay registered for that port after the server stops. Known limit: the installed app still needs the PrivacyGuard backend on the same computer; a phone can install it only from a server it reaches over HTTPS, and the default setup listens on `127.0.0.1` only.

## D-044: A bottom tab bar on phones and a two-row header on tablets

- **Decision:** Below 640 px the four primary links move into a tab bar fixed to the bottom of the screen, with icons over short labels ("Protect" is shown, "Protect & Encrypt" stays the accessible name), and the header keeps only the logo, the backend status icon, the Install app button and a one-button theme switch that cycles system, light and dark. From 640 to 1023 px the links sit in a second header row of four equal cells. From 1024 px the original single-row header is unchanged. The page, the toasts and the tab bar respect the safe-area insets (`viewport-fit=cover`).
- **Alternatives:** A hamburger menu; a horizontally scrolling nav row; keeping the wrapped desktop header.
- **Reason:** The wrapped header took 280 to 330 px of a 640 px phone screen. A tab bar keeps every page one tap away within thumb reach and needs no hidden menu. The three-way segmented theme control does not fit beside the logo at 320 px, so phones get the same choices as one cycling button.

## D-045: Cards instead of the detection table below 1024 px

- **Decision:** Below 1024 px the detected columns are a list of cards (one column, two from 640 px), each with the column name, type stamp, category, confidence, cells, sample and the type and Not sensitive controls. The switch happens in JavaScript through `useCompactLayout()` (`matchMedia('(width < 64rem)')`), so only one of the two layouts is in the page. The dataset and decrypted previews stay side-scrolling tables.
- **Alternatives:** A side-scrolling table everywhere; rendering both and hiding one with CSS.
- **Reason:** The table needs about 960 px; on a phone its controls were off screen. Rendering both would put every control in the page twice, which doubles what screen readers and tests find. The previews are data grids where comparing rows matters, so scrolling them sideways is the expected behaviour.

## D-046: Touch-sized controls and single-column grids on small screens

- **Decision:** Small buttons grow to 44 px on screens under 640 px and on any coarse pointer (`pointer-coarse:`), icon-only buttons are 44 by 44 px, and the step Back and Next buttons, the Decrypt button and the download buttons span the width on phones; download buttons there read "Download" with the file name kept for screen readers. Every grid that can hold a long file name uses `grid-cols-1` (`minmax(0, 1fr)`) as its base. The `.rule` border class moved into the `components` layer so side utilities such as `border-x-0` override it.
- **Alternatives:** 36 px small buttons everywhere; wrapping long file names.
- **Reason:** WCAG 2.5.8 and platform guidance ask for about 44 px touch targets. A grid without explicit columns sizes its track to the content, so one long file name pushed the whole page sideways at 320 px.

## D-047: Ciphers work on whole columns

- **Decision:** `CellCipher` has `seal_many` and `open_many`, and `seal` and `open` are one-item calls of them. `CellSealer.seal_column` seals every non-empty cell of a column in one call, and `open_dataset` groups the tokens of a column by cipher and key id and opens each group in one call. Inside the adapters numpy does the per-character and per-block work: Vigenère shifts one array of code points for a whole column, monoalphabetic substitution reuses one translation table per key, and S-AES builds the full 65,536-entry encryption and decryption tables of a key once and runs CBC for every cell at the same block position together. Columns are processed in chunks of 65,536 cells to bound memory. The textbook S-AES round functions stay, and a test checks that the tables equal them for every block.
- **Alternatives:** Keep one call per cell; a C extension; a GPU path.
- **Reason:** With one Python call per cell, a million-row file took minutes, and S-AES alone about 35 s per 1.4 million cells. Column batches bring S-AES to under a second with the same ciphertext format, and need no compiler or new runtime. numpy was already installed with pandas and is now pinned.

## D-048: RSA wraps one AES-256-GCM key per batch

- **Decision:** An RSA cell is `2.<wrapped key>.<nonce and ciphertext>`, all base64url. Each batch of cells gets a fresh random AES-256-GCM key, wrapped once with RSA-OAEP (SHA-256) under the job's key pair, and every cell carries that wrapped key with its own random 96-bit nonce. Decryption unwraps each distinct wrapped key once. Cells written before this format, which hold raw OAEP blocks, still decrypt.
- **Alternatives:** RSA-OAEP on every cell (the old format); one wrapped key per file stored outside the cells.
- **Reason:** Decrypting RSA-OAEP costs about 0.4 ms, so the old format needed about six minutes per 1.4 million cells to decrypt. Hybrid encryption is how RSA is used for bulk data in practice (PGP, TLS key transport). Keeping the wrapped key in every cell keeps each cell self-contained, so any single cell still opens with only the private key, and cells are about as long as before. GCM's tag gives the same tamper detection as before.

## D-049: Fernet tokens are built in batches

- **Decision:** Fernet tokens are built from the Fernet specification (version 0x80, timestamp, random 128-bit IV, AES-128-CBC with PKCS7, HMAC-SHA256) with AES from `cryptography`, running CBC for all cells of a batch at the same block position in one AES call. Opening checks every token's HMAC with a constant-time comparison before decrypting any block. Tests check that the reference `cryptography.fernet.Fernet` opens our tokens and that we open its tokens, and that changed, cut or relabelled tokens fail.
- **Alternatives:** One `Fernet.encrypt` call per cell.
- **Reason:** Per-cell calls spent most of their time in Python overhead; batches are about 2.5 times faster to seal and open, and the tokens are unchanged, so earlier files and other Fernet implementations keep working.

## D-050: Worker processes for Fernet and RSA

- **Decision:** Columns of at least 65,536 cells sealed or opened with Fernet or RSA are split into chunks of 32,768 cells and handed to a pool of local worker processes (`PG_CRYPTO_WORKERS`, default 4 or the CPU count if lower, `0` or `1` turns it off). Each chunk travels as one string with its cell lengths. The pool starts on first use with the spawn method, a broken pool falls back to the calling process, and the pool stops with the app.
- **Alternatives:** Threads; one process per CPU; no parallelism.
- **Reason:** HMAC, base64 and GCM still run once per cell, and Python threads would hold the interpreter lock for most of that. Four workers more than double throughput on a million cells, and more workers gained nothing in measurements. Keys only reach child processes of the same app on the same machine, through operating-system pipes; they are never written to disk.

## D-051: The preview seals only the rows it shows

- **Decision:** The protect preview seals only the ten rows it returns. The risk score after protection is computed from the original values and each column's treatment, not from the ciphertext.
- **Alternatives:** Seal the whole file on every preview, as before.
- **Reason:** The preview is requested every time a column's method changes; sealing a million rows each time made the page wait for nothing. Treated columns already take their exposure from the treatment, and computing uniqueness from the original values means the score no longer depends on which random IVs were drawn.

## D-052: Limits for files with millions of rows

- **Decision:** `PG_MAX_ROWS` is 2,000,000, `PG_MAX_UPLOAD_MB` is 200 (at most 2048) and `PG_MAX_DECRYPT_MB` is 1024 (at most 8192). nginx allows 201m and 1025m, its proxy timeouts and the frontend's request timeout are 600 s. CSV, TSV and text output is checked once per column; when no cell holds a control character, quote, line break or the delimiter, rows are joined directly and encoded in chunks of 50,000 rows, otherwise the `csv` module writes them as before. A test checks both paths against the `csv` module's output. Also, `.xlsx` workbooks with more than 250,000 cells are written as new workbooks in write-only mode instead of being edited in place.
- **Alternatives:** Keep 100,000 rows and 10 MB; stream files row by row end to end.
- **Reason:** The owner expects files with millions of records. A million rows of seven short columns is about 95 MB as CSV, and encrypted cells are several times longer, so decryption needs the larger cap. openpyxl's editable mode keeps every cell as an object and would need several gigabytes for such a sheet, so very large workbooks lose their original formatting but keep their data. Streaming would change every layer for a local, single-user tool.

## D-053: A hosted mode keeps no lasting keys on the server

- **Decision:** `PG_HOSTED=true` turns the backend into a shared server. The key history and unlock routes are not mounted, `/health` reports `"mode": "hosted"`, decryption with `use_saved_key` is refused, and a job's keys stay wrapped in the history store only while the job lives: they are deleted when the job expires or is purged. The `.key` download, `key_saved` and the audit's `key_saved_to_history` follow that. A key file may now be up to 1 MiB, so a browser can send all the keys it saved in one file. Uvicorn behind Caddy trusts forwarding headers, so the rate limit counts real client addresses; the backend is reachable only on Docker's internal network.
- **Alternatives:** Accounts with a history per user on the server; one shared history for everyone; turning the history off.
- **Reason:** The owner wants a public link and asked that the history stay on the system where it is used. A single server-side history would let the first visitor's lock own everyone's keys. Accounts would add sign-up, passwords and personal data to a course project. This is a deliberate exception to the local-first rule for the hosted build only; the local app is unchanged.

## D-054: A hosted build keeps the key history in the browser

- **Decision:** With `VITE_HOSTED=true` the history lives in the browser's IndexedDB. A vault RSA-OAEP 3072 key pair is made on first use. Each encryption is saved as JSON sealed with a fresh AES-256-GCM key that is wrapped to the public key, so keys are saved even while the history is locked. The private key is sealed separately by each lock: a password through PBKDF2-SHA256 with 600,000 iterations, and a device lock through the WebAuthn PRF extension and HKDF-SHA256. Until the first lock is set, the private key waits under a random key stored beside it, like the local master key. Unlocking keeps the private key in memory for 10 minutes. Decrypting with saved keys sends them as one merged key file, newest first, up to 1 MB. Devices whose authenticator has no PRF are refused with a message to use a password.
- **Alternatives:** Plain `localStorage`; a WebAuthn check as a gate with no key behind it; one symmetric key, which would need an unlock to save each new key.
- **Reason:** The keys must never be readable from browser storage alone, and saving must not need an unlock, matching the local history. PRF is the WebAuthn feature that gives a secret only the authenticator can recompute; a plain assertion has nothing to encrypt with when no server checks it.

## D-055: Vercel for the site, an Oracle Always Free VM for the API

- **Decision:** The static site deploys to Vercel from `frontend/` (`vercel.json`: SPA rewrite, security headers, long cache for assets). The API runs on an Oracle Cloud Always Free Ampere VM with `deploy/oracle/compose.yaml`: the backend image in hosted mode and `caddy:2.11.9-alpine` for automatic HTTPS on an `sslip.io` name, with body limits of 201 MiB and 1025 MiB. The page's Content-Security-Policy is written into `index.html` at build time from `VITE_API_BASE_URL`, and Vercel adds `frame-ancestors 'none'`.
- **Alternatives:** Render's free tier (512 MB, sleeps after 15 minutes, disk wiped on restart); Hugging Face Docker Spaces (no longer free); proxying the API through Vercel rewrites (120 s limit); a tunnel from the owner's computer.
- **Reason:** The backend needs about 300 MB at idle with spaCy and more for large files, and the owner chose Oracle when asked. The API address is only known when the site is built, so the policy is generated then instead of being hard-coded in `vercel.json`.
