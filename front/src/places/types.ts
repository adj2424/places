import type { LatLng } from '../map/display-geocode'
import type { SearchRecord } from '../search/search-history'

export type NearbyPlace = {
  id: string
  name?: string
  address?: string
  phone?: string
  types?: string[]
  primaryType?: string
}

export function isNearbyPlace(value: unknown): value is NearbyPlace {
  if (!value || typeof value !== 'object') return false
  const place = value as Record<string, unknown>
  return typeof place.id === 'string' && place.id.length > 0 &&
    [place.name, place.address, place.phone, place.primaryType].every(field =>
      field === undefined || typeof field === 'string') &&
    (place.types === undefined || (Array.isArray(place.types) && place.types.every(type => typeof type === 'string')))
}

export type FindPlacesResponse = {
  places: NearbyPlace[]
  total: number
  origin?: LatLng
  history?: { status: 'saved'; record: SearchRecord } | { status: 'unavailable' }
  googlePlacesApiCalls?: number
}

export type CoordinatesSearch = {
  latitude: number
  longitude: number
  radiusMeters: number
  primaryTypes?: string[]
}

export type AddressSearch = {
  address: string
  radiusMeters: number
  primaryTypes?: string[]
}

export type FindPlacesRequest = CoordinatesSearch | AddressSearch

export type FindPlacesSuccess = {
  ok: true
  data: FindPlacesResponse
}

export type FindPlacesFailure = {
  ok: false
  kind: 'retryable' | 'invalid' | 'too-many-types'
}

export type FindPlacesResult = FindPlacesSuccess | FindPlacesFailure
