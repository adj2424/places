import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { findPlaces } from './places/find-places-client'
import type { FindPlacesRequest, FindPlacesResponse } from './places/types'
import type { LatLng } from './map/display-geocode'
import { SearchForm } from './search/SearchForm'
import { PlaceList } from './results/PlaceList'
import type { PlaceListStatus } from './results/PlaceList'
import { DEFAULT_RADIUS_METERS } from './search/search-request'
import { mergeHistory, type SearchRecord } from './search/search-history'
import { getHistory } from './search/search-history-client'
import { SavedPlaces } from './results/SavedPlaces'

const SearchAreaMap = lazy(() => import('./map/SearchAreaMap'))

function originFromBody(body: FindPlacesRequest): LatLng | null {
  if ('latitude' in body) {
    return { lat: body.latitude, lng: body.longitude }
  }
  return null
}

export default function App() {
  const requestGeneration = useRef(0)
  const [status, setStatus] = useState<PlaceListStatus>('idle')
  const [results, setResults] = useState<FindPlacesResponse | null>(null)
  const [origin, setOrigin] = useState<LatLng | null>(null)
  const [radiusMeters, setRadiusMeters] = useState(DEFAULT_RADIUS_METERS)

  const [history, setHistory] = useState<SearchRecord[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [visitedHistory, setVisitedHistory] = useState(showHistory)
  const [hiddenPlaceIds, setHiddenPlaceIds] = useState<string[]>([])
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const choseView = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    getHistory(controller.signal).then(records => {
      if (controller.signal.aborted) return
      setHistory(previous => mergeHistory(previous, records))
      setLoadState('ready')
      if (records.length && !choseView.current) {
        setShowHistory(true)
        setVisitedHistory(true)
      }
    }).catch(() => {
      if (!controller.signal.aborted) setLoadState('failed')
    })
    return () => controller.abort()
  }, [loadAttempt])
  const savedAreas = useMemo(() => history.flatMap(record => record.origin
    ? [{ origin: record.origin, radiusMeters: record.radiusMeters }] : []), [history])
  const currentAreas = useMemo(() => origin ? [{ origin, radiusMeters }] : [], [origin, radiusMeters])
  const savedIds = useMemo(() => [...new Set(history.flatMap(record => record.ids))], [history])

  async function handleSearch(body: FindPlacesRequest) {
    choseView.current = true
    const generation = ++requestGeneration.current
    setResults(null)
    setStatus('loading')
    setRadiusMeters(body.radiusMeters)
    setOrigin(originFromBody(body))

    const result = await findPlaces(body)
    if (result.ok && result.data.history?.status === 'saved') {
      const { record } = result.data.history
      setHistory(previous => mergeHistory(previous, [record]))
    }
    if (generation !== requestGeneration.current) {
      return
    }

    if (!result.ok) {
      setStatus(
        result.kind === 'invalid'
          ? 'invalid'
          : result.kind === 'too-many-types'
            ? 'too-many-types'
            : 'error',
      )
      return
    }

    setOrigin(result.data.origin ?? originFromBody(body))
    setResults(result.data)
    setStatus('success')
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-6 pb-10">
      <header className="mb-5">
        <h1 className="mb-1.5 text-3xl font-semibold tracking-tight text-heading">
          Nearby explorer
        </h1>
        <p className="text-muted">
          Search places around an address or your current location.
        </p>
      </header>

      <nav aria-label="Explorer views" className="mb-4 flex gap-2">
        {['Search', 'All searches'].map((label, i) => (
          <button key={label} type="button" aria-pressed={showHistory === (i === 1)}
            className="rounded-lg border border-border px-4 py-2 aria-pressed:bg-accent aria-pressed:text-white"
            onClick={() => {
              choseView.current = true
              setShowHistory(i === 1)
              if (i === 1) setVisitedHistory(true)
              else if (showHistory) setHiddenPlaceIds(savedIds)
            }}>{label}</button>
        ))}
      </nav>
      {loadState === 'failed' && <p role="status">Saved history could not be loaded.{' '}
        <button className="underline" onClick={() => { setLoadState('loading'); setLoadAttempt(n => n + 1) }}>Retry load</button>
      </p>}
      {loadState === 'loading' && showHistory && <p role="status">Loading saved searches…</p>}
      <div hidden={showHistory}><SearchForm onSubmitSearch={handleSearch} /></div>

      {!showHistory && results && results.history?.status !== 'saved' ? (
        <p
          className="mb-4 rounded-lg border border-border bg-surface px-3.5 py-3"
          role="status"
        >
          Results found, but this search couldn’t be saved.
        </p>
      ) : null}

      <div className="grid items-start gap-4 md:grid-cols-2">
        <Suspense
          fallback={
            <div className="min-h-72 overflow-hidden rounded-xl border border-border bg-surface">
              <p className="p-4 text-muted">Loading map…</p>
            </div>
          }
        >
          <div>
            <SearchAreaMap key={showHistory ? 'history' : 'current'} areas={showHistory ? savedAreas : currentAreas} />
            {showHistory && savedAreas.length < history.length && <p role="status">Some search areas could not be placed on the map.</p>}
          </div>
        </Suspense>
        {visitedHistory && (loadState === 'ready' || history.length > 0) && <div hidden={!showHistory}><SavedPlaces ids={showHistory ? savedIds : hiddenPlaceIds} /></div>}
        {!showHistory && <PlaceList
          status={status}
          places={results?.places ?? []}
          total={results?.total ?? null}
          googlePlacesApiCalls={results?.googlePlacesApiCalls}
        />}
      </div>
    </div>
  )
}
