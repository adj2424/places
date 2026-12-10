# Places service — HTTP API (v1)

OpenAPI-style reference for the **live** inbound HTTP surface. Source of truth: `back/src/health/adapters/health-routes.ts`, `back/src/health/adapters/google-health.ts`, and `back/src/places/adapters/find-places-route.ts`.

Layer map and outbound adapters: [architecture.md](./architecture.md). Glossary: [GLOSSARY.md](../GLOSSARY.md).

## Info

| Field | Value |
|-------|-------|
| Title | Places service HTTP API |
| Version | v1 |
| Authentication | None |
| Content-Type | `application/json` for `POST /find-places` |
| JSON body limit | 32 KiB |

## Servers

| URL | Notes |
|-----|-------|
| `http://127.0.0.1:{PORT}` | Default `PORT` is **3001** (`back/src/composition/config.ts`). The default listener is `127.0.0.1`. Set `HOST=::1` for IPv6 loopback. |

Process startup requires `GOOGLE_API_KEY`, `GOOGLE_PLACES_BASE_URL`, and `GOOGLE_GEOCODING_BASE_URL` (see `back/.env.example`). Missing config prevents listen; that is not an HTTP response.

## Living-docs drift

Product docs (GLOSSARY **Health** / **Upstream unavailability**, CLAUDE.md error-mapping rules, architecture **role** rows) describe intended Google Places connectivity/auth. **This file documents what the running process returns today.** When they differ, trust this file for request/response JSON and status bodies.

---

## Paths

### Personal search history

New records in both `GET /search-history` and the saved history response from `POST /find-places` include `searchAddress`. Address searches keep the submitted address. Coordinate searches use the formatted address returned by Google reverse geocoding for the original center. When no address is available, the value is `null`; results and the search center are still saved. Older records omit this field and do not trigger a lookup.

- `GET /search-history` returns **200** with `{"records":[]}` or the saved records ordered by search date descending, then search key.

```json
{"key":"example-search","time":"2026-11-28","radiusMeters":1000,"origin":{"lat":40.7,"lng":-74},"ids":["example-place-id"],"places":[{"id":"example-place-id","name":"Example Cafe"}]}
```

Each record includes `places` in the same format as live search results. Older rows may contain only an `id`. The backend stores the New York calendar date. `time` is that calendar date formatted as `YYYY-MM-DD`. Saved Place IDs are ordered by ID. Radius must be positive and at most 50,000 meters. New searches always include the latitude and longitude used by Nearby Search. A successful empty search uses an empty IDs array.

| Status | JSON error body |
| --- | --- |
| 502 | `{"error":"search history unavailable"}` |
| 500 | `{"error":"unknown error"}` |

### `GET /health`

Liveness-style probe. Runs a live outbound check on every request (no cache).

**Operation:** healthCheck

**Outbound probe (live):** `HEAD https://www.google.com`. Does not use `GOOGLE_API_KEY` or Google Places APIs. A **200** here does **not** guarantee find-places will succeed.

#### Responses

| Status | Body | When |
|--------|------|------|
| **200** | `{ "status": "ok" }` | Probe returned an HTTP 2xx |
| **503** | `{ "status": "unhealthy" }` | Probe completed with a non-2xx status |

**Example — healthy**

```http
GET /health HTTP/1.1
Host: 127.0.0.1:3001
```

```json
{
  "status": "ok"
}
```

**Example — unhealthy**

```json
{
  "status": "unhealthy"
}
```

#### Out of contract

- No `checks` object (e.g. `googlePlaces`) in the live response.
- If `fetch` throws (network error), Express default error handling applies — not the JSON shapes above.

---

### `POST /find-places`

Nearby search centered on a **search origin**: caller coordinates or a geocoded **request address** (see [GLOSSARY.md](../GLOSSARY.md)). Returns places mapped from Google Nearby Search.

**Operation:** findPlaces

#### Request body

Exactly one **location mode** is required, plus `radiusMeters`. Extra JSON properties are stripped by Zod (not rejected).

| Field | Type | Required | Constraints |
|-------|------|----------|-------------|
| `radiusMeters` | number | yes | Finite, **positive**, maximum **50000** |
| `latitude` | number | coordinates mode | Finite, **−90** to **90** |
| `longitude` | number | coordinates mode | Finite, **−180** to **180** |
| `address` | string | address mode | Non-empty after `trim()`; must not be sent with `latitude` / `longitude` |
| `primaryTypes` | string[] | no | Each element must be a [primary type catalog](#primarytype) key |

**Location modes (XOR)**

| Mode | Body shape |
|------|------------|
| **Coordinates** | `latitude`, `longitude`, `radiusMeters`; `address` absent or whitespace-only |
| **Request address** | non-empty `address`, `radiusMeters`; `latitude` and `longitude` omitted |

**Custom validation messages** (Zod `superRefine`):

| Condition | `message` | `path` |
|-----------|-----------|--------|
| Both address and coordinates | `both address and coordinates are provided` | `["address"]` |
| Only one of lat/lng | `either address or coordinates are required` | `["latitude", "longitude"]` |
| Neither mode | `neither address nor coordinates are provided` | `[]` |

Standard Zod issues (type, range, unknown `primaryTypes` key, etc.) use default Zod `message` / `path` values.

#### Responses

| Status | Body | When |
|--------|------|------|
| **200** | [FindPlacesResponse](#findplacesresponse) | Valid body; Nearby Search completed |
| **400** | `{ "error": <Zod issue array> }` | Request failed Zod `safeParse` (no Google call) |
| **400** | `{ "error": "google geocoding invalid address" }` | Address mode with no usable geocode match |
| **400** | `{ "error": "google too many types included in primary types" }` | The selected categories expand to more included primary types than Google accepts |
| **502** | `{ "error": "google places service unavailable" }` | Classified Nearby Search failure |
| **502** | `{ "error": "google geocoding service unavailable" }` | Classified Geocoding failure |
| **500** | `{ "error": "unknown error" }` | Unclassified failure |

**Example — coordinates mode**

```http
POST /find-places HTTP/1.1
Host: 127.0.0.1:3001
Content-Type: application/json

{
  "latitude": 40.7,
  "longitude": -74,
  "radiusMeters": 500,
  "primaryTypes": ["foodAndDrink"]
}
```

```json
{
  "places": [
    {
      "id": "ChIJN1t_tDeuEmsRUsoyG83frY4",
      "name": "Example Cafe",
      "address": "123 Main St, New York, NY",
      "phone": "+1 212-555-0100",
      "types": ["cafe", "food", "point_of_interest"],
      "primaryType": "cafe"
    }
  ],
  "total": 1,
  "googlePlacesApiCalls": 1,
  "coordinates": {"latitude": 40.7, "longitude": -74},
  "history": {
    "status": "saved",
    "record": {"key":"5bc4094b-1756-493a-b309-3d1a1e8937f3","time":"2026-11-28","radiusMeters":500,"origin":{"lat":40.7,"lng":-74},"ids":["ChIJN1t_tDeuEmsRUsoyG83frY4"],"places":[{"id":"ChIJN1t_tDeuEmsRUsoyG83frY4","name":"Example Cafe","address":"123 Main St, New York, NY","phone":"+1 212-555-0100","types":["cafe","food","point_of_interest"],"primaryType":"cafe"}]}
  }
}
```

Optional place fields are omitted when Google omitted them. `website` / `websiteUri` is **not** exposed on the public body.

**Example — address mode**

```json
{
  "address": "1600 Amphitheatre Parkway, Mountain View, CA",
  "radiusMeters": 1000
}
```

The server geocodes the request address, uses the **first** geocode result as the search origin, then runs Nearby Search. The response includes that center in `coordinates`.

**Example — validation error (400)**

```json
{
  "error": [
    {
      "code": "custom",
      "path": ["address"],
      "message": "both address and coordinates are provided"
    }
  ]
}
```

Issue objects follow [Zod's `ZodIssue`](https://zod.dev) shape (`code`, `path`, `message`, and other fields Zod may include).

#### Behavior notes (live)

- **`total`:** Count of items in `places` (same length as the array).
- **`googlePlacesApiCalls`** counts the initial Nearby Search call and one call for each further Search cell in the Sweep. The count covers Nearby Search only.
- **`primaryTypes` omitted:** Passed to the service as `[]` (empty `includedPrimaryTypes` on the Google request).
- **Website filter** returns only places whose Google listing has a missing or blank website. The filter applies after search and deduplication.
- **Search coverage.** Each request starts with one Nearby Search call. When a Search cell returns 20 places and its radius exceeds 100 meters, the backend splits it into five Search cells, one of half the radius per quadrant and one of a quarter of the radius at the same center, and searches them breadth-first. Each quadrant cell center is offset by the quadrant cell radius along both axes. This leaves gaps between child searches along the north, south, east and west axes. The backend processes all queued Search cells without a total call limit. Search cells with a radius of 100 meters or less are searched once and not split. All five child cells are eligible for search, including those extending beyond the original circle. Results from every Search cell are deduplicated by place ID and filtered only by website presence. Dense areas may have additional places where splitting stops.
- **Completeness:** A circle that still returns 20 places at the minimum radius may contain additional matches. The response contains the places discovered, with no client paging parameter or completeness indicator. If any call fails, the endpoint returns its usual mapped error for the entire search.

**Example — unmatched address (400)**

```json
{
  "error": "google geocoding invalid address"
}
```

**Example — upstream unavailability (502)**

```json
{
  "error": "google places service unavailable"
}
```

The public error strings come from the backend mapper. The response omits raw Google error text, Google status codes, and stack traces.

#### Out of contract

Wrong HTTP method, unknown paths, oversize body, and malformed JSON are handled by Express/middleware — not the Zod **400** envelope.

---

## Components (schemas)

### HealthStatus

| Value | Meaning |
|-------|---------|
| `"ok"` | Health probe succeeded |
| `"unhealthy"` | Health probe failed |

Serialized as `{ "status": HealthStatus }` only.

### FindPlacesRequest

See [request body](#request-body) table. TypeScript name in route: `FindPlacesRequest`.

### FindPlacesResponse

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `places` | [NearbyPlace](#nearbyplace)[] | yes | Results (may be empty) |
| `total` | number | yes | `places.length` |
| `googlePlacesApiCalls` | number | yes | Number of Google Nearby Search calls made for this request |
| `coordinates` | object | yes | Root search center as `{latitude,longitude}` |
| `history` | object | yes | `{"status":"saved","record":…}` after commit or `{"status":"unavailable"}` on save failure. Both return the places with HTTP 200. |

### NearbyPlace

Public mapping from Google Nearby Search (website field excluded).

| Field | Type | Required | Source (Google) |
|-------|------|----------|-----------------|
| `id` | string | yes | Place id |
| `name` | string | no | `displayName.text` |
| `address` | string | no | `formattedAddress` — display on a **nearby place**, not the request **address** field |
| `phone` | string | no | `nationalPhoneNumber` |
| `types` | string[] | no | `types` |
| `primaryType` | string | no | Google's classification for that place — not the same as request [Primary type](#primarytype) keys |

### ZodErrorBody

| Field | Type | Description |
|-------|------|-------------|
| `error` | array | Zod validation issues |

### OpaqueErrorBody

| Field | Type | Description |
|-------|------|-------------|
| `error` | string | Public message mapped by the backend for the relevant status and failure, as listed under [Responses](#responses-1) |

### PrimaryType

Request-time category keys (this service's catalog). Send these keys in `primaryTypes`, not Google type strings such as `restaurant`.

Allowed values (from `PrimaryTypes` in `back/src/places/domain/google-places.ts`):

`automotive`, `business`, `culture`, `education`, `entertainmentAndRecreation`, `facilities`, `finance`, `foodAndDrink`, `geographicalAreas`, `government`, `healthAndWellness`, `housing`, `lodging`, `naturalFeatures`, `placesOfWorship`, `services`, `shopping`, `sports`, `transportation`
