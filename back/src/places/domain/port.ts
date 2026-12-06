import type { SearchRecord } from './history.js';
import type { Coordinates } from './coordinates.js';
import type { GooglePlace, PrimaryType } from './google-places.js';

export type PlacesSearchResult = {
  places: GooglePlace[];
  googlePlacesApiCalls: number;
};

export interface PlacesService {
  getSearchHistory(): Promise<SearchRecord[]>;
  saveSearchHistory(record: SearchRecord): Promise<SearchRecord>;
  getPlaces(
    coordinates: Coordinates,
    radiusMeters: number,
    primaryTypes: PrimaryType[],
    signal?: AbortSignal
  ): Promise<PlacesSearchResult>;
  getCoordinatesByAddress(address: string): Promise<Coordinates>;
  getAddressByCoordinates(coordinates: Coordinates): Promise<string>;
}

