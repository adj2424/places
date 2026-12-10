import type { Coordinates } from './coordinates.js';
import type { GooglePlace } from './google-places.js';
import type { PlacesSearchResult } from './port.js';

const EARTH_RADIUS_METERS = 6_371_008.8;
const RADIANS = Math.PI / 180;
const MIN_SPLIT_RADIUS_METERS = 100;
const NEARBY_RESULT_CAP = 20;

export type NearbySearch = (center: Coordinates, radiusMeters: number, signal?: AbortSignal) => Promise<GooglePlace[]>;

// A Search cell, offset in meters from the Search origin.
type SearchCell = { east: number; north: number; radius: number };

/**
 * Covers the Search area with Nearby Search calls, breadth-first. A cell that returns the 20-result cap
 * and has a radius over 100 m splits into five cells: one of half its radius per quadrant, and one of a quarter
 * of its radius at its center.
 *
 * Places are kept once by ID, including those beyond the Search area. A place is dropped when any
 * sighting of it has a website.
 *
 * Split cells leave gaps along the north, south, east and west axes. This is a known, accepted trade-off
 * against the extra overlap that full coverage would need.
 */
export async function sweep(
  origin: Coordinates,
  radiusMeters: number,
  nearby: NearbySearch,
  signal?: AbortSignal
): Promise<PlacesSearchResult> {
  const found = new Map<string, GooglePlace>();
  const withWebsite = new Set<string>();
  const pending: SearchCell[] = [{ east: 0, north: 0, radius: radiusMeters }];
  let googlePlacesApiCalls = 0;

  // The queue grows while it is walked, which gives breadth-first order.
  for (const cell of pending) {
    signal?.throwIfAborted();
    googlePlacesApiCalls++;
    const places = await nearby(cellCenter(origin, cell), cell.radius, signal);
    for (const place of places) {
      if (!found.has(place.id)) found.set(place.id, place);
      if (place.websiteUri?.trim()) withWebsite.add(place.id);
    }
    if (places.length === NEARBY_RESULT_CAP && cell.radius > MIN_SPLIT_RADIUS_METERS) {
      pending.push(...split(cell));
    }
  }

  return { places: Array.from(found.values()).filter(place => !withWebsite.has(place.id)), googlePlacesApiCalls };
}

function split({ east, north, radius }: SearchCell): SearchCell[] {
  const half = radius / 2;
  const children: SearchCell[] = [{ east, north, radius: radius / 4 }];
  for (const eastOffset of [-half, half]) {
    for (const northOffset of [-half, half]) {
      children.push({ east: east + eastOffset, north: north + northOffset, radius: half });
    }
  }
  return children;
}

function cellCenter(origin: Coordinates, cell: SearchCell): Coordinates {
  if (cell.east === 0 && cell.north === 0) return origin;
  const metersPerDegree = EARTH_RADIUS_METERS * RADIANS;
  const longitude = origin.longitude + cell.east / (metersPerDegree * Math.cos(origin.latitude * RADIANS));
  return {
    latitude: origin.latitude + cell.north / metersPerDegree,
    longitude: ((longitude + 540) % 360) - 180
  };
}

