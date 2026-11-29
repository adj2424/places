---
title: Supabase Search History - Plan
type: feat
date: 2026-11-27
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Supabase Search History - Plan

## Goal Capsule

- **Objective** — Reopen Nearby Explorer after switching browsers, clearing site data, or restarting the backend and recover the same personal search history.
- **Product authority** — The user confirmed hosted Supabase for the local, single-user app and asked to move existing browser history to it. This authorizes a scoped exception to the repository's database and persistence rules for search history.

## Product Contract

### Summary

Hosted Supabase Postgres becomes the sole persistent store for search history. Nearby Explorer's local backend saves completed searches and supplies the combined history. Existing browser records transfer on the first visit to the updated app from the browser profile and site address that hold them.

### Problem Frame

Search history currently belongs to a single browser profile and site address. Clearing that site's data erases the history, and another browser starts with an empty combined view.

### Key Decisions

- Use hosted Supabase Postgres for the single personal history (session-settled: user-directed — chosen over SQLite for durable hosted storage). Governs R1–R3.
- Retire browser-local history after transfer (session-settled: user-directed — chosen over continuing browser-local storage so Supabase owns all durable search history). Governs R4–R6.

### Requirements

**Saving and restoring history**

- R1. Save every successful search accepted by the app in Supabase, including a search with zero places. Preserve its timestamp, radius, display center when available, and the Google Place IDs it returned.
- R2. Use the existing local backend for access to the single personal history. Keep database credentials on the backend.
- R3. Restore All searches from Supabase on reopen. Show distinct saved circles and one entry per unique Place ID. Keep places with a missing display center in the combined list. Restore history with zero Nearby Search requests and use the existing Places UI Kit for current names and addresses.

**Moving browser history**

- R4. Import existing valid search history from each browser profile where it was saved. Repeated imports of the same record preserve one copy and report whether the transfer succeeded.
- R5. Remove only legacy search records whose import the backend confirms. Keep unconfirmed records available for retry and report records that could not be imported.
- R6. Send all new persistent writes to Supabase. When persistence is unavailable, keep currently displayed results usable and tell the user whether a search, transfer, or history load failed. Treat an unavailable history as a load error.

### Acceptance Examples

- AE1. Two overlapping searches share one café. After both saves succeed, open the app from a second browser against the same backend. All searches shows both circles and one entry for the café.
- AE2. An import is interrupted after Supabase accepts a record but before the browser receives confirmation. Reopening retries it, confirms the existing record, and removes the legacy browser copy. Supabase contains one copy of the search.
- AE3. A valid search returns zero places. After the save succeeds and site data is cleared, reopening shows the saved circle.
- AE4. Supabase is unavailable during a transfer or a new save. The app reports the failure, preserves unconfirmed legacy records for retry, and keeps any current search results visible.

### Scope Boundaries

This change covers search history for one person using the existing local app and a hosted database. Account management, sharing, public access, and deployment changes are outside this scope. Current Google business details continue to load through the Places UI Kit.

### Sources

- `front/src/search/search-history.ts` defines the legacy browser records.
- `docs/plans/2026-11-27-2210-feat-combined-search-history-plan.md` describes the combined view being retained.
- The backend access boundary follows the [Supabase data security guidance](https://supabase.com/docs/guides/database/secure-data).

---

## Planning Contract

**Product Contract unchanged.** This plan builds on the Combined Search History frontend present in the working tree. The combined view, marker behavior, and Places UI Kit provide the baseline for implementation.

### Key Technical Decisions

- KTD1. **Connect from the existing backend.** Add a small Node Postgres pool using the Supabase session pooler over verified TLS. Use a dedicated database role limited to reading and writing history in a private schema. Provision the schema and grants with a checked-in SQL migration run by a database owner. Keep the application role and connection string in backend configuration and keep history tables outside the Data API's exposed schemas. [Supabase connections](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Supabase data security](https://supabase.com/docs/guides/database/secure-data)
- KTD2. **Make each search one atomic write.** Store its stable key, integer epoch milliseconds, radius, and optional coordinate pair in a search row. Store its distinct Place IDs as child rows with their first-seen order. A unique search key and a unique search-key/Place-ID pair back retries. Within a single transaction, create the search and child rows or lock the existing search row before comparing immutable content and updating the center. A repeated write may fill a missing center. A null center never overwrites a known one. A conflicting payload returns a conflict without changing the stored search.
- KTD3. **Use one write path for migration and new searches.** The browser sends the original storage-key suffix for an import and a UUID for each new accepted search. Capture the record promptly with its available center. A later display-geocoding completion submits the same key, even if another search is now visible. The backend merge rule in KTD2 handles response reordering. The frontend applies the same rule to responses in memory.
- KTD4. **Expose history through the local API.** Use `GET /search-history` for committed records, newest first with a deterministic key tie-break, and `PUT /search-history/:key` for a single record. GET returns `200` with a records array. PUT returns `200` with the canonical record after commit. Document malformed input as `400`, an oversized body as `413`, key/content conflict as `409`, unavailable persistence as `502`, and unexpected failures as `500`. Set a history-specific body limit that accommodates the largest record supported by the legacy browser storage budget, including UTF-8 serialization and request overhead. Keep the existing 32 KiB limit on Nearby Search. A rejected oversized import retains its browser copy. Validate keys, finite safe-integer timestamps, positive radii up to the existing upper bound, nullable coordinate pairs, and opaque nonempty IDs.
- KTD5. **Keep the feature local and independent of Google search.** Bind the listener to loopback by default. The current process passes only a port to `listen`, so correct that during integration. Require a loopback socket peer, a loopback Host allowlist, and an exact match to the configured frontend Origin when supplied. Use direct socket information and ignore forwarded headers. Keep the existing CORS and Google search contracts. When the database connection is absent or offline, return a history-only availability error. Existing configuration fixtures and Google search startup should work without a live Supabase connection.
- KTD6. **Clear only acknowledged records.** When legacy records are present, tell the user to close older app tabs before starting the transfer. Legacy writers do not coordinate with the importer, and localStorage does not provide an atomic compare-and-delete. Enumerate keys in the current origin and handle failures per record. Delete a key only after a matching committed response and only if the local value still matches what was submitted. Handle denied browser storage and invalid records explicitly. Retry failures on reopen or user action. Merge live write/import confirmations with a delayed history load by key, retaining the known center. [Web Storage specification](https://html.spec.whatwg.org/multipage/webstorage.html)

### High-Level Technical Design

```mermaid
flowchart LR
  Legacy[Legacy browser records] --> HistoryClient[History client]
  Search[Accepted Nearby Search] --> HistoryClient
  HistoryClient --> LocalAPI[Local history API]
  LocalAPI --> Database[Private Supabase Postgres schema]
  Database --> LocalAPI
  LocalAPI --> Combined[Combined history view]
  LocalAPI --> Acknowledged[Committed import acknowledgement]
  Acknowledged --> Cleanup[Remove matching legacy record]
```

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Committed: SQL transaction succeeds
  Pending --> Retained: Request or write fails
  Committed --> Retained: Response lost or local value changed
  Committed --> Removed: Matching acknowledgement received
  Retained --> Pending: Retry the same key
```

### Assumptions and Live Prerequisites

- Each browser origin holding older records must visit the updated app at that same address. The migration can read records accessible to that origin and profile. If an older profile used a different loopback hostname or port, configure the backend for that exact frontend origin and restart it for the transfer.
- A Supabase project owner supplies the session pooler connection settings and applies the migration before the live database smoke check. Document how to configure the appropriate CA for certificate and hostname verification. A Google browser key is needed only to verify live Places UI Kit cards. [Supabase TLS setup](https://supabase.com/docs/guides/platform/ssl-enforcement)
- Implement the units in order in the current working tree. Keep work uncommitted by default.

---

## Implementation Units

### U1. Add durable history storage

- **Goal** — Persist a complete search and its places with retry-safe semantics.
- **Requirements** — R1, R2, R4. Follow KTD1 and KTD2.
- **Files** — Proposed `back/src/search-history/{domain,service,adapters}/`, `back/migrations/`, and backend manifests.
- **Approach** — Define the history record and storage port in the new slice. Implement the Postgres adapter and migration with schema-qualified, parameterized SQL. Compare immutable metadata and normalized Place IDs inside the write transaction before enriching the center. Use an application role distinct from the schema owner.
- **Verification scenarios** — A search with zero places persists. Duplicate IDs within a record collapse. Concurrent writes with one key yield one search. A late null payload keeps the center. Two concurrent writes proposing different centers leave one center committed and return a conflict for the other. A failed place insert rolls the search back. A distinct immutable payload with the same key leaves the existing record intact.

### U2. Serve history through the local backend

- **Goal** — Expose committed records and meaningful save and load failures behind the local API.
- **Requirements** — R1–R3, R6. Follow KTD4 and KTD5. Depends on U1.
- **Files** — History HTTP adapter, `back/src/composition/{build-app,config}.ts`, `back/src/main.ts`, `back/.env.example`, `docs/api.md`, `docs/architecture.md`, `AGENTS.md`, and `README.md`.
- **Approach** — Wire the feature through `buildApp`. Register the scoped history body parser before the generic JSON parser can consume a history write. Validate the socket peer, Host, and Origin before processing a write or returning history. Document the scoped database exception, local connection setup, HTTP contract, and migration sequence. Keep search and health routes independent of Supabase.
- **Verification scenarios** — Exercise valid, invalid, oversized, conflicting, and unavailable cases over HTTP. Check that requests with a different browser origin, an unexpected Host, or a non-loopback peer are rejected. Verify that the server listens only on loopback by default, the 32 KiB limit still applies to Nearby Search, and Google search remains usable without a database connection.

### U3. Switch the frontend and import browser history

- **Goal** — Restore All searches from Supabase and retire local history writes.
- **Requirements** — R1, R3–R6. Follow KTD3 and KTD6. Depends on U2.
- **Files** — `front/src/App.tsx`, `front/src/search/search-history.ts`, proposed `front/src/search/search-history-client.ts`, and the shared resolution of the existing backend base URL.
- **Approach** — Load the server history on startup. Use the confirmed history to restore the existing circles and ID aggregation. Keep the Search view available during loading and errors, and preserve a tab selection the user makes while startup is pending. Move legacy reads and the acknowledgement-based cleanup into the import path. Route new searches and late centers through the history endpoint. Surface save, import, and load failures separately from normal Google search results.
- **Verification scenarios** — Run AE1–AE4 and import a valid record larger than 32 KiB. Also verify that malformed legacy entries and unrelated browser keys survive cleanup, that clearing site data after a confirmed transfer preserves history, that opening All searches issues zero Nearby Search requests, and that a slow startup response cannot remove a newly confirmed search from the view.

---

## Verification Contract

- Run the existing backend `npm run typecheck` and `npm test` from `back/`. The existing composition test is in `back/tests/composition/build-app.test.ts`.
- Run the existing frontend `npm test`, `npm run build`, and `npm run lint` from `front/`. The earlier baseline had one Maps URL assertion failure in `front/src/results/PlaceList.test.tsx`. Confirm its status on the implementation baseline and report it separately if it persists.
- Use a disposable database and browser profiles for the new scenarios. Exercise the acknowledgement-loss retry and concurrent writes without risking the original browser records. AGENTS.md requires explicit permission before creating or editing test files. These scenarios can be checked through local HTTP and browser smoke checks.

## Definition of Done

- All searches restores durable coverage and unique Place IDs in a second browser.
- Committed history imports clean up their matching browser records and a failed or interrupted import remains recoverable.
- New searches write to the backend, with clear feedback if persistence is unavailable.
- The local setup and API contract are documented. Record baseline failures or live verification blocked by missing credentials.
