import type { SupabaseClient } from '@supabase/supabase-js';
import { HistoryUnavailable, type HistoryStore, type NewSearchRecord, type SearchRecord } from '../domain/history.js';

const searchDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
});

// Log diagnostic codes and known causes. Database error text can contain the submitted row.
function tableFailure(operation: string, status: number, error: { code: string; message: string }) {
  const code = /^(?:[A-Z0-9]{5}|PGRST[0-9X]{3})$/.test(error.code) ? error.code : undefined;
  let reason = 'Supabase rejected the history operation';
  if (code === 'PGRST106') reason = 'Expose public in the Supabase Data API settings';
  else if (status === 401) reason = 'Authentication failed; check SUPABASE_SECRET_KEY and SUPABASE_URL belong to the same project';
  else if (status === 403 || code === '42501') reason = 'Permission denied; check the backend key and the public table grants in migration 005';
  else if (code === '42P01' || code === '42703' || code === 'PGRST205' || code === 'PGRST204') reason = 'Missing table or column; check the public schema';
  else if (code?.startsWith('23')) reason = 'A database constraint rejected the search';
  else if (status === 0) reason = /timeout|abort/i.test(error.message) ? 'Supabase request timed out' : 'Connection to the Supabase Data API failed';
  return new HistoryUnavailable({ operation, status, code, reason });
}

export class SupabaseHistoryStore implements HistoryStore {
  constructor(private readonly client: SupabaseClient) {}

  async list(): Promise<SearchRecord[]> {
    const db = this.client.schema('public');
    const records: SearchRecord[] = [];
    let afterKey: string | undefined;

    // Page by primary key so the Data API row limit cannot truncate history.
    while (true) {
      const query = db.from('search_area')
        .select('search_key,date,radius_meters,latitude,longitude')
        .order('search_key').limit(100);
      if (afterKey !== undefined) query.gt('search_key', afterKey);
      const { data, status, error } = await query.abortSignal(AbortSignal.timeout(16000));
      if (error) throw tableFailure('read search_area', status, error);
      if (!data.length) break;

      // Read children separately so a dense search can exceed the Data API row limit.
      const idsByKey = new Map<string, string[]>();
      const keys = data.map(row => row.search_key);
      let offset = 0;
      while (true) {
        const page = await db.from('search_places').select('search_key,place_id', { count: 'exact' })
          .in('search_key', keys).order('search_key').order('place_id').range(offset, offset + 999)
          .abortSignal(AbortSignal.timeout(16000));
        if (page.error) throw tableFailure('read search_places', page.status, page.error);
        for (const place of page.data) {
          const ids = idsByKey.get(place.search_key);
          if (ids) ids.push(place.place_id);
          else idsByKey.set(place.search_key, [place.place_id]);
        }
        offset += page.data.length;
        if (!page.data.length || (page.count !== null && offset >= page.count)) break;
      }
      for (const row of data) {
        const ids = idsByKey.get(row.search_key) ?? [];
        records.push({
          key: row.search_key, time: Date.parse(row.date + 'T00:00:00Z'),
          radiusMeters: row.radius_meters, origin: { lat: row.latitude, lng: row.longitude }, ids
        });
      }
      afterKey = data[data.length - 1]!.search_key;
    }
    return records.sort((a, b) => b.time - a.time || Buffer.compare(Buffer.from(a.key), Buffer.from(b.key)));
  }

  async save(record: NewSearchRecord): Promise<SearchRecord> {
    const date = searchDay.format(record.time);
    const ids = [...record.ids].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    const db = this.client.schema('public');
    const area = await db.from('search_area').insert({
      search_key: record.key, date, radius_meters: record.radiusMeters,
      latitude: record.origin.lat, longitude: record.origin.lng
    }).abortSignal(AbortSignal.timeout(16000));
    if (area.error) throw tableFailure('insert search_area', area.status, area.error);

    if (ids.length) {
      const places = await db.from('search_places')
        .insert(ids.map(place_id => ({ search_key: record.key, place_id })))
        .abortSignal(AbortSignal.timeout(16000));
      if (places.error) throw tableFailure('insert search_places', places.status, places.error);
    }
    return { ...record, time: Date.parse(date + 'T00:00:00Z'), ids };
  }
}
