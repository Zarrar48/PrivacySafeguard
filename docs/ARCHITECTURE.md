# Architecture

PrivacyGuard is two programs that run on one computer: a FastAPI backend and a React frontend. Nothing talks to the internet at runtime.

## System context

```mermaid
flowchart LR
    person([Person])
    subgraph computer[Your computer]
        browser[Browser<br/>React app on 5173 or 8080]
        backend[FastAPI backend<br/>127.0.0.1:8000]
        storage[(storage/<br/>uploads, jobs, outputs, keys)]
        model[spaCy small model<br/>and Presidio, in process]
    end
    person --> browser
    browser -- same-origin /api through the dev proxy --> backend
    backend --> storage
    backend --> model
    person -. shares .pguard file and .key file separately .-> recipient([Recipient])
```

The Vite dev server (or the nginx image) forwards `/api`, `/health`, `/docs`, `/docs-assets` and `/openapi.json` to the backend, so the browser only ever talks to one origin.

## Backend layers

The dependency rule is `api → services → domain ← infrastructure`. `import-linter` checks it on every build.

```mermaid
flowchart TB
    api["api<br/>routers, schemas, error handlers, middleware, composition root (deps.py)"]
    services["services<br/>one class per use case"]
    domain["domain<br/>entities, ports, risk, protection, policy, bundle, audit (standard library only)"]
    infra["infrastructure<br/>parsers, detection, crypto, storage, scheduling"]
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
| `services` | `UploadService`, `AnalyzeService`, `ProtectPreviewService`, `ProcessEncryptService`, `DecryptService`, `JobService`, `CleanupService` | `infrastructure`, `api` |
| `domain` | `Dataset`, `DetectedEntity`, `RiskAssessment`, protection techniques, default policy, the `.pguard` container, the audit builder, ports (`typing.Protocol`) | Anything outside the standard library |
| `infrastructure` | pandas readers and writers, Presidio and spaCy, Fernet, local file storage, the expiry sweeper | `api`, `services` |
| `core` | Settings (`PG_*`), JSON logging with a redaction filter, filename sanitizing | Everything else in the app |

Pandas lives only in `infrastructure/parsers`. Data crosses layers as `Dataset` (column-oriented, every cell a string) and the frozen dataclasses in `domain/entities.py`.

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
    S->>D: protect_dataset (fresh random salt)
    S->>I: TabularWriter.write (formula guard)
    S->>D: pack_container, compress
    S->>I: FernetCipher.encrypt (fresh key)
    S->>I: save .pguard, audit, key, job; delete the upload
    A-->>F: job, risk, download links
    F->>A: GET /jobs/{id}/encrypted, /key, /audit
    U->>F: Decrypt with .pguard and .key
    F->>A: POST /api/v1/decrypt
    S->>I: FernetCipher.decrypt, then domain unpack and read
    A-->>F: summary, preview and a one-time download
```

## Detection

A column's type comes from three signals, combined in `domain/detection.py`:

1. **Header hints.** Token matching on the column name (`cnic`, `phone`, `salary` and so on).
2. **Value rules.** Regular expressions for CNIC and +92 numbers, numeric checks for age and salary, date parsing, a gazetteer of more than 60 Pakistani cities.
3. **Language analysis.** Presidio with `en_core_web_sm` for names, emails, locations and dates. Overlapping results are resolved in favour of the custom Pakistani recognizers.

Language analysis is skipped for columns the rules already settled, and its fuzzy types (`PERSON`, `LOCATION`, `DATE_TIME`) are ignored when the header points to a different kind of field. See [DECISIONS.md](DECISIONS.md) D-010 and D-011.

## Files and the `.pguard` format

```
plaintext container   4-byte header length | JSON header | dataset bytes (UTF-8 CSV or .xlsx)
compressed            zlib
encrypted             Fernet token
.pguard file          "PGUARD1\n" + Fernet token
.key file             URL-safe base64 key + newline
```

Keys live in `storage/keys/<job_id>.key` and nowhere else. The audit report is stored beside the encrypted file and never contains values or keys.

## Frontend

Feature-sliced and component-based, enforced by `eslint-plugin-boundaries`.

```mermaid
flowchart TB
    app[app<br/>providers, router] --> pages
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
- Server state lives in React Query. The seven-step workflow (file, analysis, overrides, policy, options, result) lives in one Zustand store in `features/workflow`.
- `/__kit` renders every primitive in both themes and exists only in development builds.

## Expiry

A sweeper starts with the app, runs once at startup and then every 60 seconds. Keys expire after `PG_KEY_TTL_MINUTES` (60) and files after `PG_FILE_TTL_MINUTES` (120). Expired items keep a small tombstone for 24 hours so the API can answer `410 expired` instead of `404`.
