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

## D-017: Expired items leave tombstones for 24 hours

- **Decision:** When an upload or job expires, its data and key are deleted at once but a small metadata record stays for 24 hours so the API can answer `410 expired`. After that the record is removed and the id answers `404`.
- **Alternatives:** Delete everything immediately (always `404`); keep records forever.
- **Reason:** The build prompt requires `410` for expired items, and a bounded tombstone keeps `storage/` from growing.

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

## D-009: Network lock in the test suite

- **Decision:** pytest runs with `--allow-hosts=127.0.0.1,::1`, and a fixture records any non-loopback connection attempt and fails the run.
- **Alternatives:** `--disable-socket` with `--allow-unix-socket`.
- **Reason:** On Windows the asyncio event loop uses a loopback socket pair, so a total socket ban breaks `TestClient`. Restricting hosts keeps the guarantee that nothing leaves the machine.
