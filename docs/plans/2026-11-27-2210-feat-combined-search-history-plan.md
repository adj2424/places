---
title: Combined Search History - Plan
type: feat
date: 2026-11-27
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Combined Search History - Plan

## Goal Capsule

- **Objective** — Reopen Nearby Explorer and see the areas you have searched and the places you found across them.
- **Means** — Browser-local history on the All searches tab (KTD1–KTD2).
- **Authority** — The Product Contract owns behavior. AGENTS.md governs implementation and verification. The linked provider terms govern use of provider data.
- **Execution** — One local frontend change. Keep changes uncommitted unless the user asks to commit. The implementer verifies the feature locally.

---

## Product Contract

### Summary

**All searches** combines successful searches automatically. It shows the existing Leaflet map with every distinct search circle and a list of unique saved Place IDs. **Search** remains available for running a new query.

### Problem Frame

`front/src/App.tsx` holds only the active request's results and map state. Reloading discards that state, so revisiting prior areas requires another Nearby Search, which can trigger several upstream calls.

### Requirements

**History and coverage**

- R1. Automatically remember each successful search accepted by the active request, including searches with zero places. The tab represents searches run after this feature is enabled in this browser profile and at this app origin.
- R2. Open All searches on startup when saved history exists. Open Search when history is empty. A successful new search updates history while the user stays on their current tab.
- R3. Draw one radius circle per distinct resolved display center and radius. Keep partially overlapping circles visible and fit the map to their combined bounds. If a successful search had no display origin, keep its places available and indicate that some areas could not be drawn.

**Places and recovery**

- R4. Show the union of saved places by Google Place ID inside All searches.
- R5. Opening All searches restores history without issuing `POST /find-places` or geocoding saved inputs. New searches use the current search flow.
- R6. If browser storage cannot save a search, the current search still works and the user sees that history could not be saved.

### Key Decisions

- Keep one combined history instead of requiring individual saves and restores. Governs R1–R4.

### Scope Boundaries

The history is local to the current browser and website origin. Account sync, server-side storage, place pins, geometry union, and using prior circles to skip parts of a fresh search are outside this change. Circles reproduce the display areas from previous searches. The address-mode display origin can differ from the backend search origin because they use separate geocoders.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Store durable IDs and display geometry.** Save one versioned localStorage entry per accepted search with its own opaque key, save time, radius, nullable display origin, and deduplicated Place IDs. Include only the geometry needed to render coverage. Take the center from the browser's coordinate input or existing Nominatim display lookup. Persist Google Place IDs under the documented exception. Independent keys let simultaneous tabs save without replacing each other's history. [Google Places storage policy](https://developers.google.com/maps/documentation/places/web-service/policies?hl=en) · [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/)
- KTD2. **Join results and geometry by request.** Use the existing request generation to decide which Nearby Search result can enter history. Once accepted, that search owns its history entry. An outstanding geocode can patch only that entry even after another search begins, and can update the live map only while its generation remains current. A geocode miss leaves the saved center null.

### High-Level Technical Design

The diagrams describe the intended flow. Component names and state representation can follow the repository's conventions.

```mermaid
sequenceDiagram
    participant App
    participant API as Existing Nearby Search
    participant Geo as Display geocoding
    participant History as Browser history
    App->>API: Submit search
    opt Address mode
        App->>Geo: Resolve display origin
    end
    API-->>App: Search result
    alt Successful and current
        App->>History: Save IDs and available geometry
        opt Display origin resolves afterward
            Geo-->>App: Resolved center
            App->>History: Patch this entry
        end
    end
```

```mermaid
flowchart TB
    History[Read and validate saved entries] --> Areas[Group distinct center and radius pairs]
    History --> IDs[Combine and order Place IDs]
    Areas --> Map[Draw circles and fit combined bounds]
```

| State | Coverage | Places |
| --- | --- | --- |
| Fresh browser | Search opens | Search opens |
| History with no IDs | Draw available circles | Show an empty list |
| History with IDs | Draw available circles immediately | List distinct Place IDs |
| Partial geocoding | Draw circles with resolved centers | List all saved Place IDs |

---

## Implementation Units

### U1. Capture and restore successful searches

- **Goal** — Keep usable browser-local history across reloads and request races.
- **Requirements** — R1, R2, R5, R6. Follow KTD1–KTD2.
- **Files** — `front/src/App.tsx`, new history module under `front/src/search/`.
- **Approach** — Read known-version records on startup. Validate fields independently enough to keep healthy records when another record is malformed. Isolate read and write failures from the search UI. Keep an in-memory entry for the current session if a write fails.
- **Verification scenarios** — Run an address search with delayed display geocoding and a subsequent coordinate search. The delayed center attaches to the original successful entry without moving the active map. Failed and superseded results add no entry. A successful empty result retains its circle. Reload after two tabs save concurrently and check that both entries restore. Invalid JSON, an unknown record version, and storage denial leave normal search usable.

### U2. Render combined coverage and tab navigation

- **Goal** — Show all saved coverage and keep the new search form accessible.
- **Requirements** — R2–R3, R5. Depends on U1.
- **Files** — `front/src/App.tsx`, `front/src/map/SearchAreaMap.tsx`, `front/src/map/search-area-bounds.ts`.
- **Approach** — Build accessible tab controls and feed the history map a deduplicated set of circles. Add a map note that address-search circles are approximate. Extend the existing bounds helper and retain the repository's fit-to-circle workaround. Fit and draw circles in a common wrapped longitude range when coverage crosses the antimeridian. Keep the single-search origin marker and preserve the in-memory Search form draft across tab switches. [Leaflet bounds reference](https://leafletjs.com/reference.html#latlngbounds)
- **Verification scenarios** — Save overlapping circles and a third search with the same center and radius as one of them. Reload and check that two circles fit in view. Check that overlapping 2 km circles near 179.99° and −179.99° longitude appear adjacent. A circle with a different radius remains distinct. A missing display center produces no circle at a fallback location. Enter an address, change the radius and categories, then switch away and back to verify the draft survives. Verify keyboard navigation and a narrow viewport.

### U3. Display saved Place IDs

- Show each saved Place ID once alongside the coverage map.
- Verify that overlapping searches with a shared ID produce a single list entry after reload.

---

## Verification Contract

- Run the existing `npm test` and `npm run build` from `front/`. Run the existing lint script for the frontend changes. Relevant existing suites include `front/src/map/search-area-bounds.test.ts`, `front/src/map/display-geocode.test.ts`, `front/src/results/PlaceList.test.tsx`, and `front/src/search/SearchForm.test.tsx`.
- Walk the new scenarios in a browser. Adding or modifying test files requires a separate explicit request under AGENTS.md.

## Definition of Done

- A reload restores coverage and the list of saved Place IDs in the same browser, with the expected behavior for overlap and missing centers.
- Required frontend checks and browser scenarios pass. Setup instructions cover history behavior. Remove temporary implementation experiments before handing off.
