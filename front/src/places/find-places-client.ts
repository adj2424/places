import { isNearbyPlace } from './types'
import { isLatLng } from '../map/display-geocode'
import { parseSearchRecord } from '../search/search-history'
import { resolveBaseUrl } from './api-base-url'
import type {
  FindPlacesRequest,
  FindPlacesResult,
  FindPlacesResponse,
} from './types'

const TOO_MANY_TYPES_ERROR = 'google too many types included in primary types'

function isAddressRequest(body: FindPlacesRequest): boolean {
  return 'address' in body
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return undefined
  }
}

function failureKind(
  status: number,
  payload: unknown,
  body: FindPlacesRequest,
): 'retryable' | 'invalid' | 'too-many-types' {
  if (status !== 400) {
    return 'retryable'
  }
  if (typeof payload !== 'object' || payload === null) {
    return 'retryable'
  }
  const error = (payload as { error?: unknown }).error
  if (typeof error !== 'string') {
    return 'retryable'
  }
  if (error === TOO_MANY_TYPES_ERROR) {
    return 'too-many-types'
  }
  if (!isAddressRequest(body)) {
    return 'retryable'
  }
  return 'invalid'
}

export async function findPlaces(
  body: FindPlacesRequest,
): Promise<FindPlacesResult> {
  try {
    const response = await fetch(`${resolveBaseUrl()}/find-places`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      const payload = await readJson(response)
      return { ok: false, kind: failureKind(response.status, payload, body) }
    }

    const payload = await readJson(response)
    if (payload === undefined) {
      return { ok: false, kind: 'retryable' }
    }

    if (typeof payload !== 'object' || payload === null) {
      return { ok: false, kind: 'retryable' }
    }

    const { places, total, googlePlacesApiCalls, coordinates, origin, history } = payload as {
      coordinates?: { latitude?: unknown; longitude?: unknown } | null
      origin?: unknown
      history?: unknown
      places?: unknown
      total?: unknown
      googlePlacesApiCalls?: unknown
    }
    if (!Array.isArray(places) || typeof total !== 'number') {
      return { ok: false, kind: 'retryable' }
    }
    if (!places.every(isNearbyPlace)) {
      return { ok: false, kind: 'retryable' }
    }

    const data: FindPlacesResponse = { places, total }
    const center = { lat: coordinates?.latitude, lng: coordinates?.longitude }
    if (isLatLng(center)) data.origin = center
    else if (isLatLng(origin)) data.origin = origin
    if (history && typeof history === 'object' && 'status' in history) {
      const record = history.status === 'saved' && 'record' in history ? parseSearchRecord(history.record) : undefined
      if (record) {
        data.history = { status: 'saved', record }
      } else {
        data.history = { status: 'unavailable' }
      }
    }
    if (
      typeof googlePlacesApiCalls === 'number' &&
      Number.isSafeInteger(googlePlacesApiCalls) &&
      googlePlacesApiCalls >= 0
    ) {
      return { ok: true, data: { ...data, googlePlacesApiCalls } }
    }
    return { ok: true, data }
  } catch {
    return { ok: false, kind: 'retryable' }
  }
}
