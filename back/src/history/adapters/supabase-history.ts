import type { SupabaseDb } from '../../shared/db/supabase.js';
import { HistoryUnavailable, type NewSearchRecord, type SearchRecord } from '../domain/history.js';
import type { HistoryStore } from '../domain/port.js';

export class SupabaseHistoryStore implements HistoryStore {
  constructor(private readonly db: SupabaseDb) {}

  async list(): Promise<SearchRecord[]> {
    const records: SearchRecord[] = [];
    let afterKey: string | undefined;

    // Page by primary key so the Data API row limit cannot truncate history.
    while (true) {
      const query = this.db
        .reader('search_area')
        .select('search_key,date,radius_meters,latitude,longitude')
        .order('search_key')
        .limit(100);
      if (afterKey !== undefined) query.gt('search_key', afterKey);
      const { data, status, error } = await query.abortSignal(AbortSignal.timeout(16000));
      if (error) throw tableFailure('read search_area', status, error);
      if (!data.length) break;

      // Read children separately so a dense search can exceed the Data API row limit.
      const idsByKey = new Map<string, string[]>();
      const keys = data.map(row => row.search_key);
      let offset = 0;
      while (true) {
        const page = await this.db
          .reader('search_places')
          .select('search_key,place_id', { count: 'exact' })
          .in('search_key', keys)
          .order('search_key')
          .order('place_id')
          .range(offset, offset + 999)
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
          key: row.search_key,
          time: Date.parse(row.date + 'T00:00:00Z'),
          radiusMeters: row.radius_meters,
          origin: { lat: row.latitude, lng: row.longitude },
          ids
        });
      }
      afterKey = data[data.length - 1]!.search_key;
    }
    return records;
  }

  async insert(record: NewSearchRecord): Promise<void> {
    const date = new Date(record.time).toISOString().slice(0, 10);
    const area = await this.db
      .writer('search_area')
      .insert({
        search_key: record.key,
        date,
        radius_meters: record.radiusMeters,
        latitude: record.origin.lat,
        longitude: record.origin.lng
      })
      .abortSignal(AbortSignal.timeout(16000));
    if (area.error) throw tableFailure('insert search_area', area.status, area.error);

    if (record.ids.length) {
      const places = await this.db
        .writer('search_places')
        .insert(record.ids.map(place_id => ({ search_key: record.key, place_id })))
        .abortSignal(AbortSignal.timeout(16000));
      if (places.error) throw tableFailure('insert search_places', places.status, places.error);
    }
  }
}

// Log diagnostic codes and known causes. Database error text can contain the submitted row.
function tableFailure(operation: string, status: number, error: { code: string; message: string }) {
  const code = /^(?:[A-Z0-9]{5}|PGRST[0-9X]{3})$/.test(error.code) ? error.code : undefined;
  let reason = 'Supabase rejected the history operation';
  if (code === 'PGRST106') reason = 'Expose public in the Supabase Data API settings';
  else if (status === 401)
    reason = 'Authentication failed; check SUPABASE_SECRET_KEY and SUPABASE_URL belong to the same project';
  else if (status === 403 || code === '42501')
    reason = 'Permission denied; check the backend key and the public table grants in migration 005';
  else if (code === '42P01' || code === '42703' || code === 'PGRST205' || code === 'PGRST204')
    reason = 'Missing table or column; check the public schema';
  else if (code?.startsWith('23')) reason = 'A database constraint rejected the search';
  else if (status === 0)
    reason = /timeout|abort/i.test(error.message)
      ? 'Supabase request timed out'
      : 'Connection to the Supabase Data API failed';
  return new HistoryUnavailable({ operation, status, code, reason });
}

