import type { SupabaseDb } from '../../shared/db/supabase.js';
import type { Logger } from '../../shared/logging/logger.js';
import { mapSupabaseHistoryError } from '../domain/errors.js';
import type { SearchRecord } from '../domain/history.js';

const searchDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

export class HistoryAdapter {
  constructor(
    private readonly db: SupabaseDb,
    private readonly logger: Logger
  ) {}

  async list(): Promise<SearchRecord[]> {
    const started = performance.now();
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
      if (error) throw mapSupabaseHistoryError('read search_area', status, error);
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
        if (page.error) throw mapSupabaseHistoryError('read search_places', page.status, page.error);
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
          searchKey: row.search_key,
          time: new Date(row.date + 'T00:00:00Z'),
          radiusMeters: row.radius_meters,
          coordinates: { latitude: row.latitude, longitude: row.longitude },
          placeIDs: ids
        });
      }
      afterKey = data[data.length - 1]!.search_key;
    }
    this.logger.info({ recordCount: records.length, durationMs: performance.now() - started }, 'search history loaded');
    return records;
  }

  async insert(record: SearchRecord): Promise<SearchRecord> {
    const started = performance.now();
    const date = searchDay.format(record.time);
    const area = await this.db
      .writer('search_area')
      .insert({
        search_key: record.searchKey,
        date,
        radius_meters: record.radiusMeters,
        latitude: record.coordinates.latitude,
        longitude: record.coordinates.longitude
      })
      .abortSignal(AbortSignal.timeout(16000));
    if (area.error) throw mapSupabaseHistoryError('insert search_area', area.status, area.error);

    if (record.placeIDs.length) {
      const places = await this.db
        .writer('search_places')
        .insert(record.placeIDs.map(place_id => ({ search_key: record.searchKey, place_id })))
        .abortSignal(AbortSignal.timeout(16000));
      if (places.error) throw mapSupabaseHistoryError('insert search_places', places.status, places.error);
    }
    this.logger.info(
      { searchKey: record.searchKey, placeCount: record.placeIDs.length, durationMs: performance.now() - started },
      'search history saved'
    );
    return { ...record, time: new Date(date + 'T00:00:00Z') };
  }
}
