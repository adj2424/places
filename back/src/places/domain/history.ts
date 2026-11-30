import type { Coordinates } from './coordinates.js';

export type SearchRecord = {
  searchKey: string;
  time: Date;
  coordinates: Coordinates;
  radiusMeters: number;
  placeIDs: string[];
};

