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

## D-009: Network lock in the test suite

- **Decision:** pytest runs with `--allow-hosts=127.0.0.1,::1`, and a fixture records any non-loopback connection attempt and fails the run.
- **Alternatives:** `--disable-socket` with `--allow-unix-socket`.
- **Reason:** On Windows the asyncio event loop uses a loopback socket pair, so a total socket ban breaks `TestClient`. Restricting hosts keeps the guarantee that nothing leaves the machine.
