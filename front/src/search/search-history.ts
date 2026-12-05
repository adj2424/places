import { isNearbyPlace, type NearbyPlace } from '../places/types'
import { isLatLng, type LatLng } from '../map/display-geocode'

export interface SearchRecord {
  key: string
  searchAddress?: string | null
  time: Date
  origin: LatLng | null
  radiusMeters: number
  places: NearbyPlace[]
}

export function parseSearchRecord(input: unknown): SearchRecord | undefined {
  if (!input || typeof input !== 'object') return
  const { key, time, radiusMeters, origin, ids, places, searchAddress } = input as Record<string, unknown>
  if (searchAddress !== undefined && searchAddress !== null && typeof searchAddress !== 'string') return
  if (typeof key !== 'string' || !key || typeof radiusMeters !== 'number' ||
      !(radiusMeters > 0 && radiusMeters <= 50000)) return
  if (origin !== null && !isLatLng(origin)) return
  const savedPlaces = places ?? (Array.isArray(ids) ? ids.map(id => ({ id })) : undefined)
  if (!Array.isArray(savedPlaces) || !savedPlaces.every(isNearbyPlace)) return
  if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(time)) return
  const date = new Date(time + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== time) return
  return { key, time: date, radiusMeters, origin, places: savedPlaces, searchAddress }
}

export function mergeHistory(current: SearchRecord[], incoming: SearchRecord[]): SearchRecord[] {
  const byKey = new Map(current.map(record => [record.key, record]))
  for (const record of incoming) {
    byKey.set(record.key, record)
  }
  return [...byKey.values()].sort((a, b) => b.time.getTime() - a.time.getTime() || a.key.localeCompare(b.key))
}
