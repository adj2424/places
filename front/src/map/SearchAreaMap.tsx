/// <reference types="google.maps" />
import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { useEffect, useRef, useState } from 'react'
type Area = { origin: { lat: number; lng: number }; radiusMeters: number }

const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
if (apiKey) setOptions({ key: apiKey })

const defaultCenter = { lat: 39.8283, lng: -98.5795 }
const defaultZoom = 4

export default function SearchAreaMap({ areas, focusRequest, showOrigin, gestureHandling }: { gestureHandling: 'auto' | 'greedy'; areas: Area[]; focusRequest: number; showOrigin: boolean }) {
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<google.maps.Map | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    const element = container.current
    if (!apiKey || !element) return
    let active = true
    Promise.all([importLibrary('maps'), importLibrary('marker')]).then(([{ Map }]) => {
      if (active) setMap(new Map(element, {
        center: defaultCenter,
        zoom: defaultZoom,
        streetViewControl: false,
        mapTypeControl: false,
        clickableIcons: false,
      }))
    }).catch(() => {
      if (active) setLoadFailed(true)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    map?.setOptions({ gestureHandling })
  }, [map, gestureHandling])

  useEffect(() => {
    if (!map) return
    if (areas.length === 0) {
      map.setCenter(defaultCenter)
      map.setZoom(defaultZoom)
      return
    }
    const unique = new Map(areas.map(area => [
      JSON.stringify([area.origin.lat, area.origin.lng, area.radiusMeters]), area,
    ]))
    const bounds = new google.maps.LatLngBounds()
    const circles = Array.from(unique.values(), ({ origin, radiusMeters }) => {
      const circle = new google.maps.Circle({
        map,
        center: origin,
        radius: radiusMeters,
        strokeOpacity: 0,
        strokeWeight: 0,
        fillColor: '#2563eb',
        fillOpacity: 0.35,
        clickable: false,
      })
      const extent = circle.getBounds()
      if (extent) bounds.union(extent)
      return circle
    })
    const marker = showOrigin ? new google.maps.Marker({
      map,
      position: areas[0].origin,
      title: 'Search origin',
    }) : null
    if (!bounds.isEmpty()) map.fitBounds(bounds, 28)
    return () => {
      marker?.setMap(null)
      circles.forEach(circle => circle.setMap(null))
    }
  }, [areas, map, focusRequest, showOrigin])

  let message: string | undefined
  if (!apiKey) message = 'Set VITE_GOOGLE_MAPS_API_KEY to display the map.'
  else if (loadFailed) message = 'Google Maps could not load.'
  else if (!map) message = 'Loading map…'

  return (
    <div aria-label="Search area" className="relative overflow-hidden rounded-xl border border-border bg-surface">
      <div ref={container} className="h-72 w-full md:h-96" />
      {message && <p role="status" className="absolute inset-0 p-4 text-muted">{message}</p>}
    </div>
  )
}
