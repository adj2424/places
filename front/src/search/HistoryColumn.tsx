import type { SearchRecord } from './search-history'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
const rowStyle = 'w-full rounded-lg px-3 py-2 text-left hover:bg-bg aria-pressed:bg-accent aria-pressed:text-white'

function historyTitle(record: SearchRecord): string {
  if (record.searchAddress) return record.searchAddress
  const location = record.origin ? `${record.origin.lat}, ${record.origin.lng}` : 'Location unavailable'
  if (record.searchAddress === null) return location
  const cities = new Set<string>()
  for (const place of record.places) {
    const city = place.address?.match(/(?:^|,)\s*([^,]+?),\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?(?:,\s*(?:USA|United States))?\s*$/)?.[1]
    if (city) cities.add(city.trim())
  }
  if (cities.size === 1) return [...cities][0]
  return location
}

export function HistoryColumn({ records, selectedKey, onSelect }: {
  records: SearchRecord[]
  selectedKey: string | null
  onSelect: (key: string | null) => void
}) {
  return (
    <aside aria-label="Search history" className="rounded-xl border border-border bg-surface p-3 md:row-span-2 lg:row-span-1">
      <h2 className="mb-2 px-3 font-semibold">Search history</h2>
      <div className="max-h-72 space-y-1 overflow-y-auto md:max-h-96">
        <button className={rowStyle} aria-pressed={selectedKey === null} onClick={() => onSelect(null)}>
          Show all
        </button>
        {records.map(record => {
          const date = dateFormat.format(record.time)
          const radius = record.radiusMeters >= 1000 ? `${record.radiusMeters / 1000} km` : `${record.radiusMeters} m`
          return (
            <button key={record.key} className={rowStyle} aria-pressed={selectedKey === record.key}
              onClick={() => onSelect(record.key)}>
              <span className="block break-words font-medium">{historyTitle(record)}</span>
              <span className="block text-sm">{date} · {radius} · {record.places.length} {record.places.length === 1 ? 'place' : 'places'}</span>
            </button>
          )
        })}
      </div>
    </aside>
  )
}
