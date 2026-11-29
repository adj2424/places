import { importLibrary, setOptions } from '@googlemaps/js-api-loader'
import { createElement, useEffect, useState } from 'react'

const key = import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY
const pageSize = 20
let ready: Promise<void> | undefined

function loadWidgets() {
  if (!ready) {
    setOptions({ key, v: 'weekly' })
    ready = importLibrary('places').then(() => undefined)
  }
  return ready
}

function Card({ id }: { id: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <li>Details unavailable for this place.</li>
  return <li>{createElement('gmp-place-details-compact', {
    'ongmp-error': () => setFailed(true),
  },
    createElement('gmp-place-details-place-request', { place: id }),
    createElement('gmp-place-name'),
    createElement('gmp-place-address'),
  )}</li>
}

export function SavedPlaces({ ids }: { ids: string[] }) {
  const [page, setPage] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const hasPlaces = ids.length > 0
  useEffect(() => {
    if (!hasPlaces || !key) return
    let active = true
    const callbacks = window as Window & { gm_authFailure?: () => void }
    const authFailed = () => { if (active) setState('failed') }
    callbacks.gm_authFailure = authFailed
    loadWidgets().then(() => active && setState('ready'), () => active && setState('failed'))
    return () => {
      active = false
      if (callbacks.gm_authFailure === authFailed) delete callbacks.gm_authFailure
    }
  }, [hasPlaces])
  return <section className="rounded-xl border border-border bg-surface p-4">
    <h2 className="font-semibold">Places found ({ids.length})</h2>
    {!hasPlaces ? <p>No places found in previous searches.</p> :
      !key || state === 'failed' ? <p role="status">Saved place details are unavailable.</p> :
      state === 'loading' ? <p role="status">Loading place details…</p> :
      <>
        <ul className="mt-3 grid gap-2">{ids.slice(page * pageSize, (page + 1) * pageSize).map(id => <Card key={id} id={id} />)}</ul>
        {ids.length > pageSize && <nav aria-label="Place pages" className="mt-3 flex items-center justify-between">
          <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page + 1} of {Math.ceil(ids.length / pageSize)}</span>
          <button disabled={(page + 1) * pageSize >= ids.length} onClick={() => setPage(page + 1)}>Next</button>
        </nav>}
      </>}
  </section>
}
