import { resolveBaseUrl } from '../places/api-base-url'
import { parseSearchRecord, type SearchRecord } from './search-history'

export async function getHistory(signal: AbortSignal): Promise<SearchRecord[]> {
  const response = await fetch(resolveBaseUrl() + '/search-history', { signal, cache: 'no-store' })
  if (!response.ok) throw new Error('Could not load saved searches')
  const { records } = await response.json()
  if (!Array.isArray(records)) throw new Error('Invalid history response')
  return records.map(value => {
    const record = parseSearchRecord(value)
    if (!record) throw new Error('Invalid history response')
    return record
  })
}
