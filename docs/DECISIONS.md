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

## D-009: Network lock in the test suite

- **Decision:** pytest runs with `--allow-hosts=127.0.0.1,::1`, and a fixture records any non-loopback connection attempt and fails the run.
- **Alternatives:** `--disable-socket` with `--allow-unix-socket`.
- **Reason:** On Windows the asyncio event loop uses a loopback socket pair, so a total socket ban breaks `TestClient`. Restricting hosts keeps the guarantee that nothing leaves the machine.
