export type LatLng = {
  lat: number
  lng: number
}

export function isLatLng(input: unknown): input is LatLng {
  if (!input || typeof input !== 'object') return false
  const { lat, lng } = input as Partial<LatLng>
  return typeof lat === 'number' && Math.abs(lat) <= 90 &&
    typeof lng === 'number' && Math.abs(lng) <= 180
}

export function nominatimToLatLng(input: unknown): LatLng | null {
  if (Array.isArray(input) && input.length >= 2) {
    const lon = Number(input[0])
    const lat = Number(input[1])
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return { lat, lng: lon }
    }
    return null
  }

  if (typeof input === 'object' && input !== null) {
    const record = input as { lat?: unknown; lon?: unknown; lng?: unknown }
    const lat = Number(record.lat)
    const lng = Number(record.lon ?? record.lng)
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng }
    }
  }

  return null
}
