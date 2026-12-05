import type { SupabaseDb } from '../../shared/db/supabase.js';
import type { Logger } from '../../shared/logging/logger.js';
import { mapSupabaseHistoryError } from '../domain/errors.js';
import type { GooglePlace } from '../domain/google-places.js';
import type { SearchRecord } from '../domain/history.js';

const searchDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

type SearchPlaceRow = {
  search_key: string;
  place_id: string;
  formatted_address: string | null;
  national_phone_number: string | null;
  display_name: string | null;
  language_code: string | null;
  latitude: number | null;
  longitude: number | null;
  types: string[] | null;
  primary_type: string | null;
  website_uri: string | null;
};

function toGooglePlace(row: Omit<SearchPlaceRow, 'search_key'>): GooglePlace {
  const displayName =
    row.display_name == null ? undefined : { text: row.display_name, languageCode: row.language_code ?? undefined };
  const location =
    row.latitude == null || row.longitude == null ? undefined : { latitude: row.latitude, longitude: row.longitude };

  return {
    id: row.place_id,
    formattedAddress: row.formatted_address ?? undefined,
    nationalPhoneNumber: row.national_phone_number ?? undefined,
    displayName,
    location,
    types: row.types ?? undefined,
    primaryType: row.primary_type ?? undefined,
    websiteUri: row.website_uri ?? undefined
  };
}

function toSearchPlaceRow(place: GooglePlace, searchKey: string): SearchPlaceRow {
  return {
    search_key: searchKey,
    place_id: place.id,
    formatted_address: place.formattedAddress ?? null,
    national_phone_number: place.nationalPhoneNumber ?? null,
    display_name: place.displayName?.text ?? null,
    language_code: place.displayName?.languageCode ?? null,
    latitude: place.location?.latitude ?? null,
    longitude: place.location?.longitude ?? null,
    types: place.types ?? null,
    primary_type: place.primaryType ?? null,
    website_uri: place.websiteUri ?? null
  };
}

export class HistoryAdapter {
  constructor(
    private readonly db: SupabaseDb,
    private readonly logger: Logger
  ) {}

  async list(): Promise<SearchRecord[]> {
    const started = performance.now();
    const { data, status, error } = await this.db
      .reader('search_area')
      .select(
        `
        *,
        search_places(
          place_id,formatted_address,national_phone_number,display_name,language_code,
          latitude,longitude,types,primary_type,website_uri
        )
      `
      )
      .order('date', { ascending: false })
      .order('search_key')
      .order('place_id', { referencedTable: 'search_places' })
      .abortSignal(AbortSignal.timeout(16000));
    if (error) throw mapSupabaseHistoryError('read search_area', status, error);

    const records: SearchRecord[] = data.map(row => ({
      searchKey: row.search_key,
      searchAddress: row.search_address === '' ? null : row.search_address ?? undefined,
      time: new Date(row.date + 'T00:00:00Z'),
      radiusMeters: row.radius_meters,
      coordinates: { latitude: row.latitude, longitude: row.longitude },
      places: row.search_places.map(toGooglePlace)
    }));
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
        search_address: record.searchAddress ?? '',
        date,
        radius_meters: record.radiusMeters,
        latitude: record.coordinates.latitude,
        longitude: record.coordinates.longitude
      })
      .abortSignal(AbortSignal.timeout(16000));
    if (area.error) throw mapSupabaseHistoryError('insert search_area', area.status, area.error);

    if (record.places.length) {
      const places = await this.db
        .writer('search_places')
        .insert(record.places.map(place => toSearchPlaceRow(place, record.searchKey)))
        .abortSignal(AbortSignal.timeout(16000));
      if (places.error) throw mapSupabaseHistoryError('insert search_places', places.status, places.error);
    }
    this.logger.info(
      { searchKey: record.searchKey, placeCount: record.places.length, durationMs: performance.now() - started },
      'search history saved'
    );
    return { ...record, time: new Date(date + 'T00:00:00Z') };
  }
}
