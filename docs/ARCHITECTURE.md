# Architecture

PrivacyGuard is two programs that run on one computer: a FastAPI backend and a React frontend. Nothing talks to the internet at runtime.

## System context

```mermaid
flowchart LR
    person([Person])
    subgraph computer[Your computer]
        browser[Browser<br/>React app on 5173 or 8080]
        backend[FastAPI backend<br/>127.0.0.1:8000]
        storage[(storage/<br/>uploads, jobs, outputs, vault)]
        platform[Device lock<br/>Windows Hello, phone or Mac lock]
        model[spaCy small model<br/>and Presidio, in process]
    end
    person --> browser
    browser -- same-origin /api through the dev proxy --> backend
    backend --> storage
    backend --> model
    browser -- WebAuthn user verification --> platform
    person -. shares the protected file and the .key file separately .-> recipient([Recipient])
```

The Vite dev server (or the nginx image) forwards `/api`, `/health`, `/docs`, `/docs-assets` and `/openapi.json` to the backend, so the browser only ever talks to one origin.

## Backend layers

The dependency rule is `api → services → domain ← infrastructure`. `import-linter` checks it on every build.

```mermaid
flowchart TB
    api["api<br/>routers, schemas, error handlers, middleware, composition root (deps.py)"]
    services["services<br/>one class per use case"]
    domain["domain<br/>entities, ports, risk, protection, policy, cell tokens, key files, formats, audit (standard library only)"]
    infra["infrastructure<br/>parsers, detection, the five ciphers, storage and vault, WebAuthn and passwords, scheduling"]
    core["core<br/>settings, redacting logging, security helpers"]
    api --> services --> domain
    infra --> domain
    api -. wires .-> infra
    api --> core
    services --> core
    infra --> core
```

| Layer | Holds | Must not import |
|---|---|---|
| `api` | HTTP only: routes, request and response schemas, the error envelope, request ids, security headers, rate limiting | Business rules |
| `services` | `UploadService`, `AnalyzeService`, `ProtectPreviewService`, `ProcessEncryptService`, `DecryptService`, `JobService`, `HistoryService`, `VaultService`, `CleanupService` | `infrastructure`, `api` |
| `domain` | `Dataset`, `DetectedEntity`, `RiskAssessment`, `protect_dataset`, default policy, cell tokens and key files (`cells.py`, with `CellSealer` and `open_dataset`), file formats, history and passkey entities, the audit builder, ports (`typing.Protocol`, including `CellCipher`) | Anything outside the standard library |
| `infrastructure` | pandas readers and openpyxl writers, Presidio and spaCy, the five `CellCipher` adapters in `crypto/` (Fernet, RSA, S-AES, Vigenère, monoalphabetic) with numpy batch code and a worker pool, local file storage, the SQLite key history, WebAuthn verification (`webauthn`), scrypt passwords, the expiry sweeper | `api`, `services` |
| `core` | Settings (`PG_*`), JSON logging with a redaction filter, filename sanitizing | Everything else in the app |

Pandas lives only in `infrastructure/parsers`. Ciphers work on whole columns (`seal_many`, `open_many`); large Fernet and RSA columns are spread over local worker processes (D-047 to D-050). Data crosses layers as `Dataset` (column-oriented, every cell a string) and the frozen dataclasses in `domain/entities.py`.

## Upload to download

```mermaid
sequenceDiagram
    actor U as Person
    participant F as Frontend
    participant A as API
    participant S as Services
    participant D as Domain
    participant I as Infrastructure
    U->>F: Choose sample.csv
    F->>A: POST /api/v1/files/upload
    A->>S: UploadService.upload
    S->>I: TabularReader.read (validate, parse)
    S->>I: save upload as generated id
    A-->>F: 201 summary and preview
    F->>A: POST /files/{id}/analyze
    S->>I: HybridEntityDetector.detect (Presidio, rules, gazetteer)
    S->>D: assess_risk
    A-->>F: entities, risk before, suggested policy
    F->>A: POST /files/{id}/protect-preview
    S->>D: protect_dataset, assess_risk
    A-->>F: protected rows and risk after
    F->>A: POST /files/{id}/process-encrypt
    S->>D: protect_dataset with a CellSealer (one fresh key per cipher, made on first use)
    S->>I: CellCipher.seal for each cell of each encrypted column
    S->>I: TabularWriter.write (same format, in place for .xlsx)
    S->>I: save protected file, audit, job; add the keys to the history; delete the upload
    A-->>F: job, risk, download links
    F->>A: GET /jobs/{id}/protected, /key, /audit
    U->>F: Decrypt the file with its key or a saved key
    F->>A: POST /api/v1/decrypt (key file, pasted key, or bearer token)
    S->>I: TabularReader.read, read_key_file or key lookup by key id
    S->>D: open_dataset (open every PG token with the key of its id and cipher)
    S->>I: TabularWriter.write (same format, types restored)
    A-->>F: summary, preview and a one-time download
```

## Detection

A column's type comes from three signals, combined in `domain/detection.py`:

1. **Header hints.** Token matching on the column name (`cnic`, `phone`, `salary` and so on).
2. **Value rules.** Regular expressions for CNIC and +92 numbers, numeric checks for age and salary, date parsing, a gazetteer of more than 60 Pakistani cities.
3. **Language analysis.** Presidio with `en_core_web_sm` for names, emails, locations and dates. Overlapping results are resolved in favour of the custom Pakistani recognizers.

Language analysis is skipped for columns the rules already settled, and its fuzzy types (`PERSON`, `LOCATION`, `DATE_TIME`) are ignored when the header points to a different kind of field. See [DECISIONS.md](DECISIONS.md) D-010 and D-011.

## Cell tokens and files

```
encrypted cell        prefix + "." + key id (12 hex) + "." + payload
prefix                PG1 Fernet, PGR RSA, PGS S-AES, PGV Vigenère, PGM monoalphabetic
key id                secret keys: first 12 hex of HMAC-SHA256(key, a per-cipher label)
                      RSA: first 12 hex of SHA-256(label + public key DER)
protected file        the upload's format: .csv, .tsv, .txt or .xlsx (.xls becomes .xlsx)
.key file             JSON {"format": "privacyguard-keys", "version": 1,
                            "keys": [{"algorithm", "key_id", "key"}, ...]}
```

Empty cells stay empty. Every other column keeps its values. Protected Excel exports contain only the sheet selected for analysis; all other sheets, including hidden sheets, are omitted, and the selected sheet is made visible. The `.xlsx` rewrite path preserves the selected sheet's styles and types; plain rewrites used by decryption retain other sheets. Decryption reads the cipher and key id from each token, so a saved key is found without asking which file it belongs to, and a key never opens a token of another cipher. A single bare key and an older raw Fernet key are accepted too. See [DECISIONS.md](DECISIONS.md) D-029, D-030 and D-036 to D-041.

## Key history and unlock

```
storage/vault/master.key       Fernet master key, created on first use, permissions 0600
storage/vault/vault.sqlite3    history (one row per encryption), history_keys (one row per key,
                               wrapped by the master key), passkeys (credential id, public key,
                               sign count) and the password hash
```

```mermaid
sequenceDiagram
    actor U as Person
    participant F as Frontend
    participant A as API
    participant V as VaultService
    participant W as Device lock
    F->>A: POST /vault/unlock/options
    A->>V: begin_unlock (single-use challenge)
    A-->>F: challenge_id and options
    F->>W: navigator.credentials.get (user verification required)
    U->>W: PIN, fingerprint, face or pattern
    W-->>F: signed assertion
    F->>A: POST /vault/unlock
    V->>V: verify origin, RP ID, signature, UV flag and counter
    A-->>F: bearer token for 10 minutes
    F->>A: GET /history, /history/{id}/key or decrypt with use_saved_key
```

The token lives only in browser memory and as a SHA-256 digest in the backend's memory. Leaving `/history` or `/decrypt` ends the session on both sides. See D-033 to D-035 and D-042.

### Hosted mode

`PG_HOSTED=true` leaves the vault and history routers out of `build_api_router`. Encryption still stores a job's keys in the history store so the `.key` download works, and `JobService.purge` and the sweeper delete them with the job. A `VITE_HOSTED=true` build swaps the vault store in `features/vault/api/store.ts` for `BrowserVault` (`features/vault/model/browserVault.ts`), which keeps sealed entries in IndexedDB; the History page, the saved-key decrypt option and the first-run lock prompt use it without other changes. See [DEPLOY.md](DEPLOY.md).

## Frontend

Feature-sliced and component-based, enforced by `eslint-plugin-boundaries`.

```mermaid
flowchart TB
    app[app<br/>providers, router, vault guard, install button] --> pages
    pages --> features
    features --> components
    features --> hooks
    features --> lib
    components --> hooks
    components --> lib
    hooks --> lib
```

- `pages` only compose features. `features/*` export through `index.ts`, and importing another feature's internals is a lint error.
- `components/ui` is stateless: props in, events out.
- Server state lives in React Query. The seven-step workflow (file, analysis, overrides, cipher per column, result) lives in one Zustand store in `features/workflow`. The unlock token lives in a separate memory-only store in `features/vault` (D-035), and the browser's install prompt in a small store in `features/install` (D-043).
- `features/vault` owns the unlock card, device detection, the WebAuthn conversions, the first-run lock prompt and the lock-on-leave guard (`VaultGuard`, mounted once in `app`); `features/history` and `features/decrypt` use its `UnlockGate`.
- `features/install` owns the header's Install app button. `public/sw.js` is a hand-written service worker that caches only the app shell; it is registered from `lib/serviceWorker.ts` in production builds.
- `/__kit` renders every primitive in both themes and exists only in development builds.

## Expiry

A sweeper starts with the app, runs once at startup and then every 60 seconds. Uploads and job files expire after `PG_FILE_TTL_MINUTES` (120). Expired items keep a small tombstone for 24 hours so the API can answer `410 expired` instead of `404`. The sweeper never touches the key history, except to delete an expired job's keys in hosted mode.
