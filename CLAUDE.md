# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Math3d-next is a 3D math visualization web app — think Desmos, but for 3D. Users define mathematical objects (points, curves, surfaces, vector fields) via LaTeX-style expressions, which are evaluated and rendered in an interactive 3D scene.

Full-stack monorepo: React 19 + Redux Toolkit frontend, Django (django-ninja) + PostgreSQL backend. 3D rendering uses [three.js](https://threejs.org) (`packages/renderer-three`).

## Common Commands

### Frontend (from repo root)

```bash
yarn install              # Install all dependencies
yarn start                # Dev server at http://math3d.localhost:3000
yarn build                # Production build (ANALYZE=true opens a bundle-size chart)
yarn lint                 # Lint all packages (via Turbo)
yarn typecheck            # TypeScript checking (via Turbo)
yarn test                 # Run all Vitest tests (via Turbo)
yarn test-e2e             # Playwright E2E tests
yarn fmt-check            # Prettier format check
```

Run a single package's tasks:

```bash
yarn workspace app test
yarn workspace @math3d/parser test
yarn workspace app storybook   # Component stories at http://localhost:6006
```

A PR touching `packages/` also gets a hosted Storybook, linked from the PR as its `storybook` deployment and deleted when the PR closes (`.github/workflows/storybook-preview.yml`).

### Task Runner (just)

```bash
just start                # Start frontend + backend dev servers
just be test              # Run backend tests (pytest)
just be typecheck         # MyPy
just fe test              # Run frontend tests (via yarn)
just fe lint              # Lint frontend (via yarn)
```

### Backend (Docker-based)

```bash
just be setup_python      # Initial setup
just be devserver         # Django dev server on :8000
just be test              # Run pytest
just be typecheck         # MyPy
```

### API Client Generation

Two frontend API clients are auto-generated, and CI validates each matches its spec:

- **v1** (Ninja app API): `packages/api/src/generated-v1/` from `webserver/openapi.v1.yaml` (dumped via `dump_openapi_v1`)
- **allauth** (headless browser auth): `packages/api/src/generated-allauth/` from `webserver/openapi.allauth.yaml` (dumped via `dump_openapi_allauth`, a trimmed subset of allauth's headless spec)

Regenerate both with:

```bash
./scripts/generate_openapi.sh
```

## Architecture

### Deployment

This app is deployed as a true react SPA hosted on a CDN with APIs powered by Django hosted elsewhere. There is no server-side rendering of React/HTML.

A release deploys the backend before the frontend (`.github/workflows/deploy-reusable.yml`), so the frontend can rely on an API field added in the same release. The reverse always happens: until the frontend deploys, and in tabs already open, the old frontend runs against the new API, so a release that removes or tightens something the old frontend uses breaks it.

The production build writes the Content-Security-Policy header into `dist/_headers` (`packages/app/vite-plugins/csp/`), so a new origin the app loads from must be added there. Browsers report violations to Sentry, and any violation fails an E2E test in CI, which runs against the production build. The dev server has no policy, so local E2E runs against it don't check one.

### Monorepo Layout (Yarn Workspaces + Turbo)

**Math evaluation pipeline** (data flows top → bottom):

- **`packages/custom-mathjs`** — Configured Math.js instance with custom functions (numerical derivatives: `diff`, `unitT`, `unitN`, `unitB`) and curated function subset. Overrides `pow`: a negative base to an odd-denominator fraction takes its real root (`realRootSign.ts`)
- **`packages/mathjs-utils`** — Math.js utilities: dependency extraction from AST nodes, LaTeX conversion
- **`packages/batch-eval`** — An optional second form of a function of numbers that returns a number or a vector, evaluated over arrays of samples at once: identical results or it declines. `parser` registers each function `fastCompile` builds; surfaces and vector fields sample through it. A speed-up only, removable by itself
- **`packages/math-grammar`** — The grammar for stored math ([ADR-0014](docs/adr/0014-grammar-for-stored-math.md)): which LaTeX text an expression may be, as one Peggy file (`grammar.peggy`), generated into JSON that `checkGrammar` interprets (Peggy is a dev dependency only). The parser and the app's math fields call it; the webserver has a Python reader (`webserver/scenes/math_grammar/`) held to its answers. After changing the grammar run `yarn workspace @math3d/math-grammar generate`. Specs fail when a generated file, one of the ADR's diagrams or the ADR's copy of the grammar is stale, when `checkGrammar` and Peggy's own parser disagree, and when MathLive rewrites an accepted example or a generated text out of the grammar; a parser spec fails when the rewrite parses differently
- **`packages/parser`** — Turns the stored expression shapes into `mathscope` nodes: LaTeX-style input (from MathLive) through transformation rules (fractions, exponents, subscripts, partial derivatives) to Math.js. Text a user wrote that is outside the grammar for stored math is an error (`GrammarError`), so test strings are written in its form: `f\left(x\right)`, `2\cdot x`, no space beside an operator, bracket or comma. Owns what text means; its README states the boundary with `mathscope`
- **`packages/mathscope`** — Evaluation engine: keeps a set of expressions evaluated in dependency order (topological sort), re-evaluates only what a change reaches, and fires change events. Works with any parser, and owns the three errors about names: cycle, duplicate, undefined. Imports Math.js only in its specs
- **`packages/validators`** — Validates parsed math expressions against expected types (e.g., "must be a 3D vector"). A graph's function is checked only for its input count; the validated function records the sample where it threw, or else its first wrong shape (`sampleFault`), which the editor shows on the field. After a throw it returns NaN without calling its body until `resetSampleFault`
- **`packages/mathitem-configs`** — Schema definitions for all 16 math object types (Point, ParametricSurface, VectorField, etc.). Each defines properties, default values, widget types, and a `make()` factory. `readColor.ts` says which text a graphic's color may be; the API's copy of the rule is `webserver/scenes/schemas/colors.py`, and `color_cases.json` beside it tests both

**App and API:**

- **`packages/app`** — Main React app (Vite, port 3000). Entry: `src/main.tsx`. Orchestrates all math packages and the viewport renderers
- **`packages/viewport-spec`** — Renderer-neutral, types-only contract for what the viewport draws (`ViewportSpec`, `ViewportHooks`, `GraphicSpec`). `app`'s `features/viewport/spec/` produces it (`useViewportSpec`) from evaluated math items; a renderer draws from it. [ADR-0009](docs/adr/0009-renderer-neutral-viewport-spec.md) records the boundary. Every renderer's scene container gets `data-scene-ready="true"` once drawn and settled, and `/app/frame/:sceneKey?renderer=` captures it, with the default renderer unless `?renderer=` names another; OG images use the default (ADR-0009, "Ready and failed").
- **`packages/renderer-three`** — The three.js renderer, the only one today (`WebGPURenderer`, falling back to WebGL2): a React `Viewport` drawing a `ViewportSpec`. The only package that imports `three`; `app` loads it only through the `React.lazy` in `features/viewport/three/`, which keeps `three` out of the main bundle
- **`packages/api`** — Auto-generated OpenAPI types (openapi-typescript) + openapi-fetch client + React Query hooks for scenes/auth
- **`packages/mock-api`** — MSW-based mock API with faker-generated data and `SceneBuilder` for tests
- **`packages/app-tests-e2e`** — Playwright E2E tests
- **`packages/cli`** — Command-line client that posts scenes to an account, for agents and scripts ([ADR-0013](docs/adr/0013-oauth-tokens-for-a-cli.md)). Node runs `src/cli.ts` directly, so its imports name their `.ts` files; its README has the usage
- **`packages/redirects`** — Cloudflare Worker that redirects `math3d.org` and `next.math3d.org` to `www.math3d.org` ([ADR-0011](docs/adr/0011-www-canonical-host.md)). Deployed by hand; deploying starts the `next` redirect

**Shared config:**

- **`packages/eslint-config`**, **`packages/tsconfig`**, **`packages/test-utils`** — Shared dev configs. test-utils provides `toNearlyEqual` matcher for floating-point comparisons

**Backend:**

- **`webserver/`** — Django REST API (runs in Docker)

### Frontend Stack

- **Rendering**: Vite dev/build, React 19, TypeScript (strict)
- **State**: Redux Toolkit. Store: `packages/app/src/store/store.ts`. The scene model (slice, selectors, MathScope evaluation) is `packages/app/src/store/scene/`
- **Drafts**: unsaved scenes are kept in `localStorage` (`packages/app/src/store/scene/drafts/`) and fitted to today's item configs when read, so they survive an added or removed property. The key prefix in `storage.ts` lists the changes to stored items that must rename it
- **UI**: [Base UI](https://base-ui.com), wrapped by the generic components in `packages/app/src/ui/` ([ADR-0006](docs/adr/0006-base-ui-and-css-modules.md)). Color tokens: `packages/app/src/globals.css`. Icons: Iconify (Lucide)
- **3D Visualization**: three.js (`features/viewport/three/` → `packages/renderer-three`; `?oit=0` draws translucency in MathBox's draw order instead of order-independently, and `?oit=blend` order-independently in one draw, without the default's exact nearest layer; `?gloss=0` lights shaded surfaces matte, as MathBox does). The app can have several renderers and has one: `services/renderer/renderers.ts` lists them, `?renderer=<key>` and the stored preference pick one, and the menu and corner pill offer a choice once a second is listed. [ADR-0015](docs/adr/0015-remove-mathbox.md#adding-a-renderer) says how to add one; [ADR-0009](docs/adr/0009-renderer-neutral-viewport-spec.md) records the renderer list, lazy boundaries and lint zones. "MathBox" in comments is [the library](https://github.com/unconed/mathbox) math3d-react draws with, whose look and sizes saved scenes were made for
- **Math Input**: MathLive (LaTeX-style input fields), installed from our fork [`@math3d/mathlive`](https://github.com/ChristopherChudzicki/mathlive) (its `MATH3D.md` says how it is kept and published). After a version change, regenerate `mathlive_symbols.json` (`node scripts/mathlive_symbol_table.mjs` in `packages/app-tests-e2e`)
- **Data Fetching**: TanStack React Query + openapi-fetch
- **Routing**: [TanStack Router](https://tanstack.com/router), file-based ([ADR-0012](docs/adr/0012-tanstack-router.md)). Under `packages/app/src/app/`: route files in `routes/`, the router in `router.ts` (options shared with test routers in `routerOptions.ts`), and the generated, committed `routeTree.gen.ts`, which the dev server and `yarn workspace app generate-routes` (run by `typecheck`) regenerate. A type error `… 'keyof FileRoutesByPath'` means a stale tree; CI fails on an uncommitted diff. Search params are validated per field and never throw (`util/lenientSearch`); outside `MainPage` and `FramePage`, read search params with `useRootSearch` and the scene key with `useRouteSceneKey`, and edit search params with `useSetSearch` (`services/navigation/`)
- **Styling**: CSS Modules (types auto-generated by `typed-css-modules`)
- **Help docs**: `HelpPage/docs/**/*.md`, compiled at build time by the markdown plugin in `packages/app/vite-plugins/` (front-matter schema: `help-docs/compileHelpDoc.ts`). Its specs run in the `node` Vitest project
- **Path alias**: `@/*` maps to `src/*`. Imports leaving a module's folder use it; lint bans `../`

`packages/app/src` follows [Bulletproof React](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)'s tiers, imported one way — shared → features → app ([ADR-0007](docs/adr/0007-bulletproof-react-layout.md)):

- **Shared**: `ui/` (generic components), `util/`, `services/` (React Query, session, URL layers, renderer choice, Sentry, Google Analytics), `store/` (incl. `store/scene/`), `config/`, `types/`
- **Features**: `features/{viewport,editor,sceneActions,library,auth}` — no feature imports another
- **App**: `app/` — routes, providers, `app/pages/` composing features

`import/no-restricted-paths` in `packages/app/eslint.config.mjs` enforces the tiers.

### Backend Stack

- **Framework**: Django 6 + django-ninja (v1 API), Python 3.15
- **DB**: PostgreSQL 18 (Docker, port 5431 host / 5432 container)
- **Auth**: django-allauth headless (browser flows) + Django session auth. The API is also an OAuth server (device flow only, staff accounts only) for `packages/cli` ([ADR-0013](docs/adr/0013-oauth-tokens-for-a-cli.md)): `scenes_write_token_auth` and `scenes_read_token_auth` (`main/ninja_auth.py`) accept its bearer tokens on scene create and update, and on the list of the account's scenes; `any_token_auth` accepts one of any scope on `GET /v1/me/`. Device codes live in Django's default cache, the `django_cache` table
- **Rate limit**: creating a scene (`POST /v1/scenes/`, `POST /v1/legacy_scenes/`) costs points against a budget per client IP, by the minute and by the day (`scenes/throttle.py`). `.env.development` turns it off with `DISABLE_SCENE_RATE_LIMIT`, which refuses to boot on a deployment
- **API specs**: `webserver/openapi.v1.yaml` and `webserver/openapi.allauth.yaml`, dumped via management commands (see API Client Generation above)
- **Deps**: Managed with `uv` (`webserver/pyproject.toml` + `webserver/uv.lock`)
- **Key apps**: `scenes/` (scene management, math item validation), `authentication/`

### Testing

- **Frontend unit tests**: Vitest + Testing Library + MSW mocks. Config in `packages/app/vitest.config.ts`
- **Backend tests**: pytest + pytest-django + factory-boy. Config in `webserver/pyproject.toml`. They run against PostgreSQL, like dev and production — `just be test` supplies `DATABASE_URL`. `main/test_settings.py` refuses to start on any other engine, and settings have no SQLite fallback — an unset `DATABASE_URL` leaves Django's dummy backend, which fails on any query. See "Running backend tests" below. `test_settings.py` also clears every variable in the `EnvConfig` schema except `DATABASE_URL` before loading `main.settings`, then pins `IS_DEPLOYMENT=False` (clearing it alone would leave the suite in deployment posture, which refuses to boot). So the suite behaves identically everywhere, and a local `.env` — `DISABLE_CSRF=True`, say — cannot change what it asserts.
- **E2E**: Playwright in `packages/app-tests-e2e/`. Chromium runs every file, in two projects: files in `src/tests/viewport/` run in `chromium-3d`, which draws the 3D scene and has its own worker cap; every other test runs with 3D off. A test that needs the canvas goes in that folder. Firefox and WebKit run only the math-field files (`MATH_FIELD_TESTS` in `playwright.config.ts`), since key events, text insertion and focus styling differ between browsers
- **Seed scenes**: `webserver/scenes/seed_scenes/` (`qa/` per graphical feature, `examples/`), loaded by `./manage.py load_seed_scenes` (from a worktree, `scripts/manage_worktree.sh load_seed_scenes`). A Django migration that rewrites `items`, or a schema that fills in a missing property, must re-dump the seed files, or their round-trip test fails

#### Running backend tests

`just be test` (from the repo root) is the normal path — it runs pytest in a one-off webserver container against the compose postgres.

pytest-django creates a separate `test_`-prefixed database, so the dev database is never touched. That name is fixed, though, and Django autoclobbers it on startup: **two backend suites must not run at once**, or the second drops the first's database mid-run. Set `TEST_DB_NAME` (which must start with `test_`) to give a worktree or parallel agent its own; the command below names it after the checkout directory.

From a worktree, `just be test` does not work — compose would try to start a duplicate stack on ports the main checkout already holds. Run against the main checkout's database from `webserver/`. No direnv or `.env` is needed: `main/test_settings.py` supplies the suite's whole settings environment, and `DATABASE_URL` plus `TEST_DB_NAME` are the only settings inputs it takes from outside. An exported `DJANGO_SETTINGS_MODULE` would bypass it entirely — pytest-django prefers it over the `pyproject.toml` value — so `webserver/conftest.py` refuses to run the suite under any other settings module.

```bash
DATABASE_URL=postgresql://docker:docker@localhost:5431/math3d TEST_DB_NAME=test_math3d_$(basename $(git rev-parse --show-toplevel)) uv run pytest # pragma: allowlist secret
```

**After a Python dependency change**, the backend comes up with `ModuleNotFoundError` even on a freshly rebuilt image: `docker-compose.yml` mounts the named volume `venv-data` over `/app/.venv`, and Docker seeds a named volume from the image only when the volume is empty. Re-sync the venv in place:

```bash
docker compose run --rm webserver uv sync --frozen --all-groups
```

(`docker volume rm math3d-next_venv-data` also works, at the cost of a full rebuild.) After a Python version change, run `docker compose build webserver` first; the re-sync then replaces the venv, which still points at the old interpreter. CI is unaffected: each run starts with an empty volume.

**After the postgres image major version changes** (e.g. the 16 → 18 bump), the `db` service comes up empty: `PGDATA` is major-versioned (`/var/lib/postgresql/<major>/docker`), so a new major finds no data directory and runs `initdb`. The previous major's files are left intact — in the `db-data` volume, or, for majors predating it, in the orphaned anonymous volume. Repopulate:

```bash
docker compose run --rm webserver uv run ./manage.py migrate
docker compose run --rm webserver uv run ./manage.py seed_test_data
```

#### Running E2E tests locally

The E2E tests hit a real backend and a real frontend server, and the full suite takes only a few minutes (only the `chromium-3d` project draws the 3D scene). Lint, typecheck, and unit tests do NOT catch E2E breakage — **before declaring work on `packages/app` complete, run the E2E files your change can break** (`yarn test-e2e src/tests/<path>`). Run the full suite only when you can't name what the change reaches: routing, auth, the app shell, shared `ui/`, the store, a dependency bump. CI runs the full suite on every PR.

1. Backend up: `docker compose up -d` (from the main checkout). One-time DB prep (also after test credentials change, and after the postgres image version changes — see "Running backend tests"): `docker compose run --rm webserver uv run ./manage.py migrate` and `... seed_test_data`. `seed_test_data` also writes the seeded user's `SocialAccount` row, so re-run it after pulling in a change to the dummy identity. It also seeds an author-less "Anonymous Scene", the quickest way to reach "Save a copy" by hand. Re-seeding resets the seeded user's password hash, which signs out any session they already have.
2. The main checkout needs a gitignored `.env` with `VITE_DISPLAY_AUTH_FLOWS=true` (the committed `.env.development` defaults it off). The suite signs in through the dummy provider and needs nothing Google-specific; to exercise Google by hand, see docs/development.md's "Testing Google sign-in locally".
3. Frontend: handled automatically — Playwright's `webServer` config reuses a dev server already running at `TEST_APP_URL`, or starts one (`yarn start`) if nothing is serving it. No production build needed locally; CI serves a production build via `yarn preview` to test the real artifact.
4. `yarn test-e2e` runs the full suite (`yarn test-e2e src/tests/<path>` for one file; `just e2e` is an alias). It is self-sufficient in any shell and any checkout: the script runs Playwright under Node's `--env-file-if-exists` flags, so the checkout's `.env.development` + `.env` fill in whatever the environment doesn't already set (real env vars win, so ad-hoc overrides like `TEST_APP_URL=... yarn test-e2e` still work). Global setup also verifies the server at `TEST_APP_URL` actually serves _this_ checkout (via the `X-Checkout-Root` header the Vite dev/preview server emits) and fails with instructions if not — so testing the wrong checkout's code is loud, never silent.

The full suite and the math-field files need Playwright's Firefox and WebKit builds: `yarn workspace app-tests-e2e playwright install chromium firefox webkit`, once per Playwright version. Without them, add `--project='chromium*'`.

Concurrent suite runs (e.g. main checkout + worktrees at once) are supported: the backend and database are shared, but each ephemeral test user gets its own dummy-provider identity — a UUID reinterpreted as a decimal integer uid — so runs never collide without coordination.

##### E2E from a git worktree

Worktrees get their own frontend port so they never test the main checkout's code by accident:

1. `yarn install` (once per worktree)
2. `./scripts/setup_worktree_env.sh` (once) — writes a `.env` with a dedicated port (3002–3009, already trusted by the backend)
3. `yarn test-e2e` (or `just e2e`) — starts this worktree's own dev server on its port; the main checkout's `:3000` server is untouched. If the suite ends up pointed at another checkout's server, the global-setup identity check fails with instructions.

The docker backend and database are shared with the main checkout — never `docker compose up` from a worktree. That rules out `just start` here too (it wraps `docker compose up`); for a standalone dev server use `yarn start`, which loads the worktree's `.env` and so its port. To run a management command against the worktree's own `webserver/` code, use `scripts/manage_worktree.sh <command>`; it mounts this checkout's `webserver/` into a one-off container of the main checkout's compose stack.

Troubleshooting:

- "The server at ... serves ..., but this suite is testing ..." from global setup means a stale env var (usually `TEST_APP_URL` or `APP_BASE_URL` exported by another checkout's direnv, or by an earlier command in the same shell) is pointing the suite at the wrong server — env vars beat the checkout's env files by design. Unset it or start a fresh shell in this checkout.
- "sent no X-Checkout-Root header" means the dev server predates the identity header — restart it.
- The suite cannot run at all while `.env` carries the `DISABLE_CSRF=True` block from docs/development.md's "Testing Google sign-in locally": global setup fails with `Expected csrftoken from provider/token`, because Django sets no CSRF cookie with the middleware removed. Remove the block to run E2E.
- Widespread `Expected sessionid from provider/token` failures mean either the backend still has `ENABLE_SIGNUP=false` (re-run `docker compose up -d` from the main checkout; a container's environment is fixed at creation, so `restart` will not pick up `.env.development`) or the seeded users have no dummy identity (re-run `seed_test_data`, which is idempotent).
- Saves failing with a 429 mean the main checkout's `.env` still has `DISABLE_SCENE_RATE_LIMIT=false`, or the backend container predates that variable in `.env.development`. Remove the line and re-run `docker compose up -d` from the main checkout.
- A backend without `IS_DEPLOYMENT=False` (set in `.env.development`) doesn't install the dummy provider, and the whole suite fails.
- Widespread CORS/CSRF failures from a worktree port mean the backend container predates the multi-port trust config — re-run `docker compose up -d` from an up-to-date main checkout — or the worktree's `.env` names a different host than the main checkout's `APP_BASE_URL` (the backend trusts worktree ports only on that host). Fix the host in the worktree's `APP_BASE_URL`/`TEST_APP_URL`.
- `ImproperlyConfigured: ... must not be enabled on a deployment` from the backend container means it predates the `IS_DEPLOYMENT` rename and still carries `IS_DEVELOPMENT`; a container's environment is fixed at creation, so `docker compose up -d` to recreate it.

### Environment

- Node 26.14.0 (see `.nvmrc`), Yarn 4.8.1 (corepack)
- Dev env vars in `.env.development` (committed); local overrides in `.env` (gitignored). `yarn start`, `yarn test` and `yarn test-e2e` load both via `node --env-file-if-exists`, so no direnv is needed; variables already set in the shell win over both files. `yarn build` deliberately loads neither
- Pre-commit hooks (`.pre-commit-config.yaml`, run with [prek](https://prek.j178.dev/)): Prettier (JS/TS), Ruff (Python), trailing whitespace, secret detection, zizmor (GitHub Actions security; `.github/workflows/zizmor.yml` adds the online audits). On PRs, `.github/workflows/autofix.yml` runs them and the autofix.ci App pushes any fixes back to the branch. Renovate bumps hook revs

## Conventions

- Pull requests must follow the template in `.github/pull_request_template.md`
- Frontend tests: `*.test.tsx` / `*.spec.ts`
- Backend tests: `*_test.py`
- CSS Modules: `Component.module.css`
- Lint is strict: `max-warnings=0`
- ESLint extends presets (the strict ones for typescript-eslint and jsx-a11y) and adds rules of our own, such as the import rules; `packages/eslint-config/index.js` gives the reason for each rule turned off. `packages/app/eslint.config.spec.ts` checks that the app's import rules still reject what they should
