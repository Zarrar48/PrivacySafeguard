<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="branding/logo/privacyguard-logo-dark.svg">
    <img src="branding/logo/privacyguard-logo.svg" alt="PrivacyGuard" width="320">
  </picture>
</p>

<p align="center"><strong>Share the data. Not the identities.</strong></p>

<p align="center">
  <a href="https://github.com/Zarrar48/PrivacySafeguard/actions/workflows/ci.yml"><img src="https://github.com/Zarrar48/PrivacySafeguard/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0B6F66" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/python-3.13-0B6F66" alt="Python 3.13">
  <img src="https://img.shields.io/badge/node-%E2%89%A524-0B6F66" alt="Node 24 or newer">
</p>

PrivacyGuard finds personal data in CSV, text and Excel files, scores how identifying the file is, and encrypts each sensitive column with the cipher you pick. Every cipher turns back into the original with its key. The output keeps your file's format and every other column as it was. Everything runs on your own computer: there are no accounts, no cloud and no network calls at runtime.

![The protection step: a cipher per column, a live preview and the risk before and after](docs/screenshots/protect-light.png)

## How it works

1. **Upload** a `.csv`, `.tsv`, `.txt` (delimited), `.xlsx` or `.xls` file. It is checked, parsed as text and stored under a random id.
2. **Detect** sensitive columns from three signals: the column name, rules on the values (CNIC, +92 phone numbers, ages, salaries, dates, more than 60 Pakistani cities) and Presidio with a small spaCy model for names, emails and places. You can correct any column.
3. **Score** the privacy risk from 0 to 100. Each column contributes `sensitivity × exposure × confidence × uniqueness`, and the top three columns explain the score.
4. **Encrypt** each column with one of five ciphers, or keep it. Every cell becomes one token, and decryption brings the exact value back. The preview and the projected risk update as you choose.

| Cipher | What it is | Use it for |
|---|---|---|
| **Fernet** (default) | AES-128-CBC with HMAC-SHA256 and a random IV per cell | Real data |
| **RSA** | RSA-2048 with OAEP (SHA-256); the private key opens it | Real data, and seeing public-key encryption |
| **S-AES** | Simplified AES: 16-bit blocks and key, two rounds, CBC mode | Learning; its 65,536 keys can all be tried |
| **Vigenère** | Polyalphabetic shift over letters and digits | Learning; easy to break |
| **Monoalphabetic** | One fixed substitution of letters and digits | Learning; letter frequencies give it away |
5. **Download** the results:

| File | What it is | Share it? |
|---|---|---|
| `name.encrypted.csv` (or `.tsv`, `.txt`, `.xlsx`) | Your file in the same format, with only the chosen columns changed | Yes |
| `name.key` | A JSON file with one key for each cipher you used. Also saved in your key history for good | Yes, through a **different channel** from the file |
| `name.audit.json` | What was found, what was done and the risk before and after. Never holds a value or a key | Yes |

6. **Decrypt** a file PrivacyGuard encrypted, as CSV, TSV, TXT or Excel, with its key file, a pasted key, or a saved key. The encrypted columns get their original values back and nothing else changes.

**Key history.** Every key is kept in a local key history, wrapped with a master key on this computer. Before it shows a saved key, PrivacyGuard asks the device to confirm it is you: Windows Hello (PIN, face or fingerprint) on Windows, the screen lock on Android, Face ID or Touch ID on Apple devices, or a security key. A PrivacyGuard password is the fallback for browsers without a device lock. Device unlock needs the page to be opened on `localhost`, not `127.0.0.1`. The history locks again as soon as you leave it, and until you set a lock, PrivacyGuard asks for one each time you open it.

**Install as an app.** Choose **Install app** at the top to add PrivacyGuard to your start menu, dock or home screen. Where the browser has no install prompt (Safari, Firefox), the button shows the steps for your device. The installed app opens in its own window and still uses the PrivacyGuard running on your computer; its service worker keeps only the app's own files for offline start and never stores your files or keys. Installing and the offline cache need the production build (`docker compose up --build`, or `npm --prefix frontend run build` and `npm --prefix frontend run preview`). A phone can install PrivacyGuard only from a server it reaches over HTTPS.

The original upload is deleted as soon as protection succeeds. The protected file and audit report expire on the server after two hours, and you can purge a job at any time; the key stays in the history until you delete it.

## Quick start

You need Git, Python 3.13 and Node.js 24 or newer (`.nvmrc` pins 26).

```bash
git clone https://github.com/Zarrar48/PrivacySafeguard.git
cd PrivacySafeguard
npm run setup
npm run dev
```

Open <http://localhost:5173> and choose **Try with sample data**, or upload `sample_data/sample.csv`. The API and its documentation are at <http://localhost:8000/docs>.

`npm run setup` creates `backend/.venv`, installs the pinned Python packages and the spaCy model, copies the `.env.example` files and installs the frontend. It works the same on Windows, macOS and Linux.

### With Docker

```bash
docker compose up --build
```

Open <http://localhost:8080> (use `localhost` so device unlock works). Only `127.0.0.1:8080` is published. The backend is reachable only from the frontend container, and files are kept in the `storage` volume until they expire. The key history lives in the same volume. `docker compose down -v` removes the volume and everything in it.

## Commands

| Command | Purpose |
|---|---|
| `npm run setup` | Create the Python environment, install everything, copy the `.env` files |
| `npm run dev` | Backend on port 8000 and frontend on port 5173 together |
| `npm run check` | Every lint, type, architecture, test, coverage, build and audit check |
| `npm run e2e` | Playwright against the real backend and the built frontend (first run: `npx --prefix frontend playwright install chromium`) |
| `npm run test` | Backend and frontend unit and integration tests |

Backend tools run through `node scripts/backend.mjs <tool> ...` so the virtual environment is used on every system, for example `node scripts/backend.mjs pytest -k risk`.

## Configuration

The backend reads `PG_*` variables from the environment or `backend/.env`.

| Variable | Default | Meaning |
|---|---|---|
| `PG_HOST`, `PG_PORT` | `127.0.0.1`, `8000` | Where the API listens |
| `PG_STORAGE_DIR` | `../storage` | Uploads, jobs, outputs and the key history |
| `PG_MAX_UPLOAD_MB` | `200` | Largest accepted upload |
| `PG_MAX_DECRYPT_MB` | `1024` | Largest file accepted for decryption (encrypted cells are longer) |
| `PG_MAX_ROWS`, `PG_MAX_COLUMNS` | `2000000`, `200` | Dataset limits |
| `PG_CRYPTO_WORKERS` | `4`, or fewer on a smaller CPU | Local worker processes for Fernet and RSA on large columns; `0` or `1` turns them off |
| `PG_HOSTED` | `false` | Shared-server mode for a public deployment: no key history on the server (see [Deploy](docs/DEPLOY.md)) |
| `PG_DETECTION_SAMPLE_SIZE` | `1000` | Values sampled per column for detection |
| `PG_FILE_TTL_MINUTES` | `120` | Lifetime of uploads and outputs |
| `PG_UNLOCK_MINUTES` | `10` | How long the key history stays unlocked |
| `PG_WEBAUTHN_RP_ID` | `localhost` | The name device locks are bound to |
| `PG_WEBAUTHN_ORIGINS` | `http://localhost:5173,http://localhost:4173,http://localhost:8080` | Pages allowed to use device unlock |
| `PG_CORS_ORIGINS` | `http://localhost:5173` | Comma-separated origins allowed to call the API |
| `PG_RATE_LIMIT_PER_MINUTE` | `60` | Upload, decrypt, unlock and history requests per client per minute |
| `PG_LOG_LEVEL` | `INFO` | Log level of the redacting JSON logger |

## Project layout

```
backend/    FastAPI app: api -> services -> domain <- infrastructure, plus core
frontend/   React 19, Vite, Tailwind CSS 4, React Query and Zustand, feature-sliced
docs/       Architecture, API, risk model, security model, decisions, course mapping
branding/   Logos and icons, used as given
sample_data/  Synthetic sample files and the script that generates them
scripts/    Cross-platform setup, dev runner and repository checks
```

The layer rules are enforced in CI by `import-linter` for the backend and `eslint-plugin-boundaries` for the frontend.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): layers, the upload-to-download flow, the cell token format and the key history
- [API](docs/API.md): every endpoint, with `curl` examples and the error codes
- [Risk model](docs/RISK_MODEL.md): the scoring formula, the weights and a worked example
- [Security model](docs/SECURITY_MODEL.md): what is protected, how, and what is not
- [Course mapping](docs/COURSE_MAPPING.md): how the project maps to an Information Security course
- [Decisions](docs/DECISIONS.md): every ambiguous choice, with alternatives and reasons
- [Deploy](docs/DEPLOY.md): a public link with the site on Vercel and the API on a free Oracle Cloud VM

## Security

PrivacyGuard is a single-user tool with no login. Keep it bound to `127.0.0.1` and do not expose its ports to a network. Detection is heuristic and the risk score is an estimate, not a k-anonymity or differential-privacy guarantee, so review the detected columns and the protected preview before you share anything. Use Fernet or RSA for real data; S-AES, Vigenère and monoalphabetic substitution are there to learn from.

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Run `npm run check` before you open a pull request.

## License

[MIT](LICENSE)
