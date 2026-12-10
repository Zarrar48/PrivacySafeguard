# PrivacyGuard: working rules

Local-first web app that detects sensitive data in CSV and Excel files, scores privacy risk, protects fields, encrypts the result with Fernet and decrypts it again. Nothing leaves the machine.

## Commands

| Command | Purpose |
|---|---|
| `npm run setup` | Create `backend/.venv`, install requirements, copy `.env` files, `npm ci` in `frontend/` |
| `npm run dev` | Backend (port 8000) and frontend (port 5173) together |
| `npm run check` | Every lint, type, architecture, test, build and audit gate |
| `npm run e2e` | Playwright against the real backend and the built frontend |
| `docker compose up --build` | Backend and nginx-served frontend, published only on `127.0.0.1:8080` |

Backend tools run through `node scripts/backend.mjs <tool> ...` so the venv is used on every OS.

## Architecture rules

Backend dependency rule: `api -> services -> domain <- infrastructure`.

- `domain`: standard library only. Entities, enums, ports (`typing.Protocol`), risk model, protection techniques, policies, gazetteer.
- `services`: one class per use case, constructor-injected ports. Never imports `infrastructure` or `api`.
- `infrastructure`: adapters that implement ports (parsers, Presidio and spaCy, Fernet, file storage, scheduler). Pandas lives only in `infrastructure/parsers`.
- `api`: thin routers, Pydantic schemas, error handlers. `api/deps.py` is the only composition root.
- `core`: settings, redacting logging, security helpers. Imports nothing else from the app.
- `import-linter` enforces this in CI. Domain entities are never returned from routes.

Frontend is feature-sliced and component-based.

- `pages` compose features only. `features/*` export through `index.ts`; no deep imports across features.
- `components/ui` is pure and stateless. `components` never import `features`.
- Server state in React Query, workflow state in one Zustand store, strict TypeScript, no `any`.
- `eslint-plugin-boundaries` enforces this in CI.

## Style

- Comments: section headings (`# --- Detection ---`) and one-line notes above non-obvious helpers only. No narration, no commented-out code, no TODO or FIXME. `node scripts/check-comments.mjs` enforces it.
- No gradients anywhere in the UI, SVG or CSS. Solid colours only. `node scripts/check-no-gradient.mjs` enforces it.
- Brand assets in `branding/` are transparent and used as given. Never recolour or add backgrounds.
- Python: ruff (line length 100), `mypy --strict`, type hints everywhere. TypeScript: strict, Prettier, named exports.
- Conventional Commits.

## Versions

LTS wherever one exists, latest stable otherwise, never pre-release tags. Pin exact versions. Python 3.13, Node 24 or newer (`.nvmrc` says 26). Deviations are recorded in `docs/DECISIONS.md`.

## Privacy rules

- Raw sensitive values and keys never appear in logs, error messages, API error bodies or audit files. Tests prove it.
- No runtime network calls outside localhost: no CDN fonts, analytics or remote model downloads.
- Only synthetic data in samples and tests.
- Never write author roll numbers, emails or phone numbers into the repository.

## Where things are decided

`docs/DECISIONS.md` records every ambiguous choice with alternatives and reasons. Update it whenever you make one.
