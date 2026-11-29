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
