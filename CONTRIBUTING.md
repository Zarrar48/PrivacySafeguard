# Contributing

Thanks for helping. This project values small, well-tested changes.

## Set up

You need Git, Python 3.13, Node.js 24 or newer (the repo pins 26 in `.nvmrc`) and, optionally, Docker for `docker compose up --build`.

```bash
git clone https://github.com/Zarrar48/PrivacySafeguard.git
cd PrivacySafeguard
npm run setup
npm run dev
```

## Before you open a pull request

```bash
npm run check
```

It runs ruff, mypy, import-linter, ESLint, TypeScript, Prettier, the gradient, comment and contrast checks, every test suite with its coverage thresholds, the production build and the dependency audits. Run `npm run e2e` too when you change user-facing behaviour (first run: `npx --prefix frontend playwright install chromium`).

## House rules

- **Layers.** The backend dependency rule is `api → services → domain ← infrastructure`. The frontend is feature-sliced: pages compose features, features export through `index.ts`, UI primitives are stateless. Both are enforced by the linters.
- **Comments.** Only short section headings and one-line notes above helpers whose purpose is not obvious. No narrating comments, no commented-out code, no TODO or FIXME. `node scripts/check-comments.mjs` enforces it.
- **No gradients.** Solid colours only, in code, CSS and SVG. `node scripts/check-no-gradient.mjs` enforces it.
- **Brand assets** in `branding/` are used as given. Do not recolour them or add backgrounds.
- **Privacy.** Raw values and keys never appear in logs, errors or audit files. Use synthetic data in tests and samples. Do not add author roll numbers, emails or phone numbers anywhere.
- **Versions.** LTS where one exists, otherwise the latest stable release. Pin exact versions. Record deviations in [docs/DECISIONS.md](docs/DECISIONS.md).
- **Accessibility.** Every change to the interface must keep WCAG 2.2 AA: keyboard operable, visible focus, status never shown by colour alone.
- **Commits.** [Conventional Commits](https://www.conventionalcommits.org/), for example `fix(backend): reject empty sheets`.

## Tests

- Backend: `npm run test:backend`. Coverage must stay at or above 80% overall and 90% for `domain` and `services`.
- Frontend: `npm run test:frontend`.
- End to end: `npm run e2e` runs the demo script, upload errors, the keyboard-only flow and axe checks in both themes against the real backend and the built frontend.

## Reporting bugs and ideas

Use the issue templates. For security problems follow [SECURITY.md](SECURITY.md) instead.
