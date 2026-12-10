import type { Logger } from '../../shared/logging/logger.js';
import type { SearchRecord } from '../domain/history.js';
import type { HistoryAdapter } from '../adapters/history.js';
import type { GooglePlacesAdapter } from '../adapters/google.js';
import type { GoogleGeocodingAdapter } from '../adapters/geocoding.js';
import type { PrimaryType } from '../domain/google-places.js';
import type { PlacesSearchResult, PlacesService } from '../domain/port.js';
import type { Coordinates } from '../domain/coordinates.js';
import { sweep } from '../domain/sweep.js';

export class PlacesServiceImpl implements PlacesService {
  constructor(
    private readonly googlePlacesAdapter: GooglePlacesAdapter,
    private readonly googleGeocodingAdapter: GoogleGeocodingAdapter,
    private readonly historyAdapter: HistoryAdapter,
    private readonly logger: Logger
  ) {}

  async getPlaces(
    coordinates: Coordinates,
    radiusMeters: number,
    primaryTypes: PrimaryType[],
    signal?: AbortSignal
  ): Promise<PlacesSearchResult> {
    const result = await sweep(
      coordinates,
      radiusMeters,
      (center, radius, cellSignal) =>
        this.googlePlacesAdapter.getPlaces(center.latitude, center.longitude, radius, primaryTypes, cellSignal),
      signal
    );
    this.logger.info(
      { radiusMeters, googlePlacesApiCalls: result.googlePlacesApiCalls, resultCount: result.places.length },
      'sweep completed'
    );
    return result;
  }

  async getCoordinatesByAddress(address: string): Promise<Coordinates> {
    const coordinates = await this.googleGeocodingAdapter.geocode(address);
    return coordinates;
  }

  async getAddressByCoordinates(coordinates: Coordinates): Promise<string> {
    return this.googleGeocodingAdapter.reverseGeocode(coordinates);
  }

  async getSearchHistory(): Promise<SearchRecord[]> {
    const records = await this.historyAdapter.list();
    return records.sort((a, b) => b.time.getTime() - a.time.getTime());
  }

  async saveSearchHistory(record: SearchRecord): Promise<SearchRecord> {
    return this.historyAdapter.insert({
      ...record,
      places: Array.from(new Map(record.places.map(place => [place.id, place])).values())
    });
  }
}
