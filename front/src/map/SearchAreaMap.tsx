import { Fragment, useEffect, useMemo } from 'react'
import { Circle, CircleMarker, MapContainer, TileLayer, useMap } from 'react-leaflet'
import { boundsForSearchArea } from './search-area-bounds'
import 'leaflet/dist/leaflet.css'

export type Area = { origin: { lat: number; lng: number }; radiusMeters: number }

function wrappedAreas(areas: Area[]) {
  const unique = [...new Map(areas.map(area => [
    JSON.stringify([area.origin.lat, area.origin.lng, area.radiusMeters]), area,
  ])).values()]
  if (unique.length < 2) return unique
  const longitudes = unique.map(area => area.origin.lng).sort((a, b) => a - b)
  let start = longitudes[0]
  let largestGap = start + 360 - longitudes[longitudes.length - 1]
  for (let i = 1; i < longitudes.length; i++) {
    const gap = longitudes[i] - longitudes[i - 1]
    if (gap > largestGap) {
      largestGap = gap
      start = longitudes[i]
    }
  }
  return unique.map(area => area.origin.lng >= start ? area : {
    ...area, origin: { ...area.origin, lng: area.origin.lng + 360 },
  })
}

function FitAreas({ areas }: { areas: Area[] }) {
  const map = useMap()
  useEffect(() => {
    if (!areas.length) return
    const bounds = areas.map(area => boundsForSearchArea(area.origin, area.radiusMeters))
    map.fitBounds(bounds.reduce((combined, next) => combined.extend(next)), {
      padding: [28, 28], maxZoom: 16,
    })
  }, [areas, map])
  return null
}

export default function SearchAreaMap({ areas }: { areas: Area[] }) {
  const circles = useMemo(() => wrappedAreas(areas), [areas])
  const origin = circles[0]?.origin
  const center: [number, number] = origin ? [origin.lat, origin.lng] : [39.8283, -98.5795]

  return (
    <div
      className="min-h-72 overflow-hidden rounded-xl border border-border bg-surface"
      aria-label="Search area"
    >
      <MapContainer
        center={center}
        zoom={origin ? 13 : 4}
        scrollWheelZoom
        className="h-72 w-full md:h-96"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitAreas areas={circles} />
        {circles.map(({ origin, radiusMeters }) => (
          <Fragment key={JSON.stringify([origin.lat, origin.lng, radiusMeters])}>
            <CircleMarker
              center={[origin.lat, origin.lng]}
              radius={6}
              pathOptions={{
                color: '#1d4ed8',
                fillColor: '#1d4ed8',
                fillOpacity: 1,
              }}
            />
            <Circle
              center={[origin.lat, origin.lng]}
              radius={radiusMeters}
              pathOptions={{
                color: '#1d4ed8',
                fillColor: '#3b82f6',
                fillOpacity: 0.15,
              }}
            />
          </Fragment>
        ))}
      </MapContainer>
    </div>
  )
}
