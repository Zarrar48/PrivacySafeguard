# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Repository scaffold: root scripts, setup and dev runners, repository checks for gradients, comments and colour contrast, branding assets and CI.
- Backend foundation in layers (`api`, `services`, `domain`, `infrastructure`, `core`) with `import-linter` contracts, CSV, TSV, delimited text, `.xlsx` and `.xls` upload, parsing as text, previews and local storage under generated ids.
- Hybrid detection of sensitive columns from column names, value rules (CNIC, +92 phone numbers, age, salary, dates, a gazetteer of Pakistani cities) and Presidio with `en_core_web_sm`, with per-column overrides.
- Risk scoring from 0 to 100 with per-column contributions and the top three drivers, before and after protection.
- Five reversible ciphers per column: Fernet (the default), RSA-2048 with OAEP, Simplified AES in CBC mode, Vigenère and monoalphabetic substitution, each with its own token prefix and key, and a one-cipher-for-every-column choice. S-AES, Vigenère and monoalphabetic are labelled as teaching ciphers in the interface, the audit and the risk score.
- Output in the input's format: CSV, TSV and text keep their delimiter, `.xlsx` workbooks are edited in place so other sheets, styles and types survive, and `.xls` becomes `.xlsx`. Only the chosen columns change.
- A separate JSON `.key` file with every key of the job, an audit report without values or keys, decryption of encrypted CSV, TSV, text and Excel files with a key file, a pasted key or a saved key, and a one-time download of the restored file.
- A permanent key history in SQLite with keys wrapped under a local master key, listing every encryption with its columns, ciphers, keys and risk. Older single-key entries are migrated.
- Device unlock for the key history through WebAuthn (Windows Hello, Android screen lock, Face ID or Touch ID, security keys) with a password fallback, short in-memory unlock sessions and a History page. The history locks when you leave History or Decrypt, and a first-run dialog asks for a lock until one is set.
- An installable app: web manifest with shortcuts, a service worker that keeps only the app shell for offline start, and an Install app button with install steps for iPhone, iPad, Android, Mac, Windows and other devices.
- Frontend with design tokens in light and dark themes, UI primitives, the seven-step protect workflow, decryption, landing page and a development-only component kit.
- Playwright end-to-end, keyboard, responsive and axe accessibility tests.
- A phone and tablet layout checked from 320 px up: a bottom tab bar and a compact header on phones, a two-row header on tablets, card views of the detected columns, touch-sized controls, full-width step buttons and no sideways page scroll.
- Fast encryption and decryption of files with millions of rows: ciphers work on whole columns, S-AES and Vigenère run vectorized with numpy, Fernet tokens are built in batches, RSA wraps one AES-256-GCM key per batch, large Fernet and RSA columns use local worker processes (`PG_CRYPTO_WORKERS`), the preview seals only the rows it shows, and CSV output is written column by column. Limits are now 2,000,000 rows, 200 MB uploads and 1 GB files to decrypt.
- Docker Compose setup: the backend image and an nginx image that serves the built frontend and proxies the API, published only on `127.0.0.1:8080`.
- README, issue templates and project documentation (architecture, API, risk model, security model, decisions, course mapping).
- A hosted mode for a public link: `PG_HOSTED` makes the backend keep no lasting keys, a `VITE_HOSTED` build keeps each visitor's key history encrypted in their browser (password or WebAuthn PRF device lock), `frontend/vercel.json` deploys the site to Vercel, and `deploy/oracle` runs the API on a free Oracle Cloud VM with Caddy and automatic HTTPS. See `docs/DEPLOY.md`.

### Removed

- Masking, redaction, pseudonymization, hashing and generalization, with their presets, parameters and options. Every protection is now reversible with its key.

### Security

- Upload checks on extension, content signature, size, rows, columns, macros and uncompressed `.xlsx` size.
- Formula-injection guard on every value PrivacyGuard generates, counted in the audit report; untouched and decrypted values are written exactly.
- One error envelope with fixed messages, request ids, security headers, a strict content security policy, a body-size limit and per-client rate limiting of upload, decrypt, unlock and history.
- Identical `decryption_failed` responses for every wrong, malformed or tampered key or cell.
- WebAuthn with required user verification, single-use challenges, signature-counter checks and a password throttle; unlock tokens are stored only as digests and never logged.
- JSON logging through a redaction filter. Tests search logs, error bodies and audit files for every input value and the key, and fail on any outbound network lookup.
- In Docker, the backend sits on an internal network with no route out, both containers run as non-root users on read-only file systems, and request bodies are never buffered to disk by nginx.
- CI enforces the coverage thresholds, the contrast check, the end-to-end suite and a smoke test of the Docker setup.
