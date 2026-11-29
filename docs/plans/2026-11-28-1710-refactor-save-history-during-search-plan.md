---
title: Save search history during Nearby Search
type: refactor
date: 2026-11-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Save search history during Nearby Search

## Goal Capsule

One search action should both find places and remember the area for the next visit. Supabase owns the personal history. The Search and All searches views continue to run in the web app.

## Product Contract

- **R1.** A successful `POST /find-places` saves one search with its actual center, requested radius, completion time and distinct returned Place IDs. A zero-result search still records the area. Failed searches create no history.
- **R2.** If the database write fails, return the successful search results and show “Results found, but this search couldn’t be saved.” Only confirmed records belong in All searches.
- **R3.** On reopen, `GET /search-history` restores all committed searches. Overlapping areas retain their circles and each Place ID appears once in the combined list.
- **R4.** Retire the client write endpoint, device history, import controls, compatibility helpers, write and import retries, and related instructions. Previously saved Supabase records remain readable, including records with an unknown center. Records held only on a device will be absent from the app. The implementation has no reason to access or erase them.

## Implementation Units

### U1. Save once at the end of each successful search

In `back/src/composition/build-app.ts`, construct the existing history service once and inject it into both routes. In `back/src/places/adapters/find-places-route.ts`, keep input validation, geocoding, cancellation, recursive search and Places error mapping. After the full search succeeds, generate a server UUID and timestamp. Map the root coordinates to the history record’s lat/lng fields. Persist the IDs of the filtered places returned to the caller. Individual recursive Google calls never create records. Keep the atomic insertion of the search and its child IDs in the existing tables. Remove the replay comparison, late-center update and conflict handling once their only caller is gone. Fresh installations need only the grants required for reads and inserts. Existing installations can use the new flow with their current schema.

Preserve the existing successful response fields. Add the resolved `origin` and a discriminated `history` outcome: `{status: "saved", record}` after commit, or `{status: "unavailable"}` when persistence fails. Both return HTTP 200. Catch save errors separately and return a generic status without database details. Bound database wait time, including connection acquisition and query execution. Skip persistence for a search canceled before completion. Once persistence starts, let the transaction finish even if the response connection closes. A manually repeated POST is a new search.

### U2. Retire the public history writer

In `back/src/search-history/adapters/history-routes.ts`, remove the PUT route, its payload validator, oversized parser and write-only HTTP error mapping. Keep the GET response and database read-failure handling. Share the existing direct-peer, Host and Origin guard between GET and POST because both now access personal history. Apply it before contacting Google or the database. Preserve the Nearby Search request-size limit, configured CORS origin and health behavior. Existing SQL records require no migration.

### U3. Render the server result and remove the device history path

Update `front/src/places/types.ts`, `front/src/places/find-places-client.ts` and `front/src/App.tsx` to consume the new response. Use the returned origin for the completed search circle. Render successful results even when saving failed. Merge confirmed records by key into the combined view, including confirmations for searches superseded on screen. Only the latest request may change the current results, map or warning. Merge delayed GET responses without losing newer saves.

Keep history types and pure merge logic in `front/src/search/search-history.ts` and the GET client in `front/src/search/search-history-client.ts`. Remove client-generated search records, device access, import actions, write retries, and the second write for a late display center. Remove the independent display lookup from this flow wherever the server origin supplies the same information. Preserve history loading, read retry, tab selection and Places UI Kit cards.

### U4. Align documentation and verify

Update `docs/api.md`, `README.md`, `docs/architecture.md` and relevant `AGENTS.md` descriptions for the POST response, GET read path and access requirements. Remove obsolete setup and migration instructions from living documentation. Prior plans are historical context. This follow-up supersedes their client-write and import instructions.

## Verification Contract

- Inspect network traffic for one address search and one coordinate search. Each sends one search POST. Its returned center and radius match the stored circle. A recursive search creates exactly one search row.
- Search overlapping areas with a shared place, then perform an empty search. Reopen the app and confirm all areas and one entry for the shared place using GET alone. Check an existing Supabase record with a missing center still contributes its IDs.
- Disconnect the database. Confirm current results and the exact warning appear, and a failed GET remains distinguishable from empty history. Invalid input or a Google failure creates no record.
- Exercise rejected Host, Origin and peer requests, the retired PUT route, concurrent search responses and a delayed startup GET. Inspect application code and active documentation for retired storage and import paths. Opening the app with old device data must never read, transfer or clear it.
- Run existing backend typecheck and tests, then frontend tests, lint and build. Record the pre-existing PlaceList URL assertion separately if it reproduces. Use disposable data for manual checks. Leave test files and commits to a separately authorized request.
