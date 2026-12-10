# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Nearby Explorer: finds places **without websites** around an address or coordinates via Google Places Nearby Search. Two independent npm packages, each with its own lockfile — there is no root workspace, so always run npm from inside `back/` or `front/`. Node 22 (>= 22.22.2).

- `back/` — Node + Express 5 API (TypeScript ESM, Zod, Pino, Supabase). Listens on `127.0.0.1:3001`.
- `front/` — React 19 + Vite + Tailwind v4 app on port 3000. Calls the API directly (`VITE_PLACES_BASE_URL`, default `http://127.0.0.1:3001`); there is no Vite proxy, CORS is handled by the backend (`CORS_ORIGIN`).

## Commands

Backend (from `back/`):

```bash
cp .env.example .env      # once; `npm run dev` uses `tsx --env-file=.env` and fails without it
npm run typecheck         # tsc --noEmit
npm test                  # vitest run (tests/**/*.test.ts)
npx vitest run tests/composition/build-app.test.ts   # single file
npx vitest run -t "name"  # single test by name
npm run dev
```

Frontend (from `front/`):

```bash
npm run dev
npm test                  # vitest, tests colocated as src/**/*.test.ts(x)
npx vitest run src/search/SearchForm.test.tsx
npm run lint
npm run build             # tsc -b && vite build — this is the frontend typecheck (no separate script)
```

`typecheck` and `test` must not need a `.env` or a real Google key. After backend changes run `typecheck` + `test`; after frontend changes run `test` + `build`.

## Working rules

- **Never commit changes unless the user explicitly says to.** Finishing a task is not permission to commit; leave changes uncommitted in the working tree.
- **Do not create, add, expand, or rewrite tests unless the user explicitly asks for tests in that request.** Fixes and features mean production code only.
- Ask before adding new outbound integrations (beyond Google Nearby Search, Geocoding, and Supabase history), other persistence, auth, queues, deploy tooling, or exposing the service beyond localhost.
- Frontend: ask before changing CORS, Places error mapping / results failure copy, adding result pins or inventing place coordinates, or adopting a hexagonal layout in the frontend.
- When HTTP request/response fields or status codes change, update `docs/api.md` in the same change. When layout or scripts change, update `docs/architecture.md` (and this file).
- Don't log request bodies by default.

## Backend architecture

Feature slices under `back/src/<slice>/{domain,service,adapters}/` (`health`, `places`), plus `shared/` (Google HTTP client, Supabase db, Pino logger) and `composition/`.

- **Composition root:** `buildApp(config, logger)` in `back/src/composition/build-app.ts` constructs every adapter/service and registers routes; it never listens. `main.ts` does `loadConfig()` → `createLogger` → `buildApp` → `listen`. HTTP tests use the same `buildApp` with `supertest` — never re-wire routes separately for tests. Each slice gets a Pino child logger (`component: 'health' | 'places' | 'history' | 'supabase'`).
- **Config:** all env vars are read and Zod-validated only in `composition/config.ts` (nested object: `config.server`, `config.google`, `config.supabase`).
- **Dependency rule (intended):** domain and service must not import Express/HTTP types. Request validation (Zod) and domain-error → HTTP mapping happen in the inbound route adapter: **400** validation / unmatched geocode / too many types, **502** upstream unavailability (Google 5xx, timeout, network), **500** unexpected. `/health` returns **503** when unhealthy — a separate concept from find-places 502.
- **Find-places Sweep** (`places/domain/sweep.ts`, called by `places/service/places-service.ts`): Nearby Search caps at 20 results, so `sweep(origin, radiusMeters, nearby, signal)` searches breadth-first — when a Search cell returns exactly 20 results and its radius > 100 m, it splits into five half-radius cells, one per quadrant and one at its center (centers computed on the sphere). Axis gaps between child cells are known and accepted. Places are deduped by ID, and any sighting with a `websiteUri` drops the place. The response reports `googlePlacesApiCalls`. Address mode geocodes first (`latitude`+`longitude` XOR `address`).
- **Search history:** each successful `POST /find-places` saves the circle and returned place IDs to hosted Supabase Postgres (`public` schema, backend secret key, two separate inserts). A save failure does not fail the search — it's reported in the 200 response. `GET /search-history` returns records newest-first; search days use the New York timezone.

Endpoints: `GET /health`, `POST /find-places`, `GET /search-history`. Full field-level contract: `docs/api.md`.

## Frontend architecture

- `App.tsx` owns cross-panel state: current search, history, and a **request generation** guard so only the latest response updates current results.
- Feature folders: `search/` (form, request body building, history column/client), `places/` (find-places client, types, category catalog), `map/` (Google Maps JS API via `@googlemaps/js-api-loader`, needs `VITE_GOOGLE_MAPS_API_KEY`; draws origin marker + radius circle and saved circles), `results/` (list, API-call count, idle/loading/error states).
- Styling is Tailwind utilities on JSX; theme tokens in `src/index.css`.
- Place rows have no coordinates; links to Google Maps use the place ID.

## Docs precedence

`README.md` (setup), `docs/api.md` (HTTP fields — wins for wire format), `docs/architecture.md` (layers, adapters), `GLOSSARY.md` (glossary). Code and package scripts win over all docs for runtime behavior. `docs/plans/` and `docs/solutions/` are historical snapshots, not the current contract — but `docs/solutions/` is worth searching for past gotchas (YAML frontmatter with `module`, `tags`, `problem_type`).

## Agent skills

### Issue tracker

GitHub Issues on `adj2424/places`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the root, ADRs in `docs/adr/`. See `docs/agents/domain.md`.
