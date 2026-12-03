import type { Coordinates } from './coordinates.js';
import type { GooglePlace } from './google-places.js';

export type SearchRecord = {
  searchKey: string;
  time: Date;
  coordinates: Coordinates;
  radiusMeters: number;
  places: GooglePlace[];
};

