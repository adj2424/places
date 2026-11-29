import { isLatLng, type LatLng } from '../map/display-geocode'

export interface SearchRecord {
  key: string
  time: number
  origin: LatLng | null
  radiusMeters: number
  ids: string[]
}

export function isSearchRecord(input: unknown): input is SearchRecord {
  if (!input || typeof input !== 'object') return false
  const value = input as Partial<SearchRecord>
  if (typeof value.key !== 'string' || !value.key || !Number.isSafeInteger(value.time) ||
      typeof value.radiusMeters !== 'number' || !(value.radiusMeters > 0 && value.radiusMeters <= 50000)) return false
  return (value.origin === null || isLatLng(value.origin)) &&
    Array.isArray(value.ids) && value.ids.every(id => typeof id === 'string' && id.length > 0)
}

export function mergeHistory(current: SearchRecord[], incoming: SearchRecord[]): SearchRecord[] {
  const byKey = new Map(current.map(record => [record.key, record]))
  for (const record of incoming) {
    byKey.set(record.key, record)
  }
  return [...byKey.values()].sort((a, b) => b.time - a.time || a.key.localeCompare(b.key))
}
