import { describe, it, expect } from 'vitest';
import { sweep, type NearbySearch } from '../../src/places/domain/sweep.js';
import type { Coordinates } from '../../src/places/domain/coordinates.js';
import type { GooglePlace } from '../../src/places/domain/google-places.js';

const origin: Coordinates = { latitude: 40, longitude: -74 };

function places(count: number, prefix = 'p'): GooglePlace[] {
  return Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}` }));
}

type Call = { center: Coordinates; radiusMeters: number };

/** Stub Nearby Search that records each Search cell it is asked about. */
function stubNearby(respond: (call: Call, index: number) => GooglePlace[]) {
  const calls: Call[] = [];
  const nearby: NearbySearch = async (center, radiusMeters) => {
    const call = { center, radiusMeters };
    calls.push(call);
    return respond(call, calls.length - 1);
  };
  return { calls, nearby };
}

function metersBetween(a: Coordinates, b: Coordinates): number {
  const radians = Math.PI / 180;
  const north = (b.latitude - a.latitude) * radians;
  const east = (b.longitude - a.longitude) * radians * Math.cos(a.latitude * radians);
  return Math.hypot(north, east) * 6_371_008.8;
}

describe('sweep', () => {
  it('searches only the Search area when the result is not full', async () => {
    const { calls, nearby } = stubNearby(() => places(19));

    const result = await sweep(origin, 1000, nearby);

    expect(calls).toEqual([{ center: origin, radiusMeters: 1000 }]);
    expect(result.googlePlacesApiCalls).toBe(1);
    expect(result.places).toHaveLength(19);
  });

  it('splits a full Search cell into four quadrant cells and one center cell of half the radius', async () => {
    const { calls, nearby } = stubNearby((_, index) => (index === 0 ? places(20) : []));

    const result = await sweep(origin, 1000, nearby);

    expect(result.googlePlacesApiCalls).toBe(6);
    const children = calls.slice(1);
    expect(children.map(child => child.radiusMeters)).toEqual([500, 500, 500, 500, 500]);
    const offsets = children.map(child => metersBetween(origin, child.center)).sort((a, b) => a - b);
    expect(offsets[0]).toBe(0);
    for (const offset of offsets.slice(1)) expect(offset).toBeCloseTo(500 * Math.SQRT2, -1);
    const quadrants = children
      .filter(child => child.center.latitude !== origin.latitude)
      .map(
        child =>
          `${Math.sign(child.center.latitude - origin.latitude)},${Math.sign(child.center.longitude - origin.longitude)}`
      );
    expect(new Set(quadrants).size).toBe(4);
  });

  it('searches breadth-first and stops splitting at 100 meters', async () => {
    const { calls, nearby } = stubNearby(() => places(20));

    const result = await sweep(origin, 400, nearby);

    expect(result.googlePlacesApiCalls).toBe(31);
    expect(calls.map(call => call.radiusMeters)).toEqual([400, ...Array(5).fill(200), ...Array(25).fill(100)]);
    // Every split cell, including off-center ones, searches its own center again.
    const centers = calls.map(call => `${call.center.latitude.toFixed(6)},${call.center.longitude.toFixed(6)}`);
    for (const parent of centers.slice(1, 6)) expect(centers.slice(6)).toContain(parent);
  });

  it('keeps one copy of a place seen in several Search cells', async () => {
    const { nearby } = stubNearby((_, index) => (index === 0 ? places(20) : places(2)));

    const result = await sweep(origin, 1000, nearby);

    expect(result.places.map(place => place.id)).toEqual(places(20).map(place => place.id));
  });

  it('drops a place when any sighting of it has a website', async () => {
    const first: GooglePlace[] = [
      { id: 'later-has-site' },
      { id: 'first-has-site', websiteUri: 'https://example.com' },
      { id: 'blank-site', websiteUri: '  ' },
      ...places(17)
    ];
    const { nearby } = stubNearby((_, index) =>
      index === 0 ? first : [{ id: 'later-has-site', websiteUri: 'https://example.com' }, { id: 'first-has-site' }]
    );

    const result = await sweep(origin, 1000, nearby);

    const ids = result.places.map(place => place.id);
    expect(ids).not.toContain('later-has-site');
    expect(ids).not.toContain('first-has-site');
    expect(ids).toContain('blank-site');
  });

  it('keeps places found beyond the Search area', async () => {
    const outside: GooglePlace = { id: 'outside', location: { latitude: 41, longitude: -74 } };
    const { nearby } = stubNearby(() => [outside]);

    const result = await sweep(origin, 100, nearby);

    expect(result.places).toEqual([outside]);
  });

  it('passes the signal to Nearby Search and stops once it is aborted', async () => {
    const controller = new AbortController();
    const signals: (AbortSignal | undefined)[] = [];
    const nearby: NearbySearch = async (_center, _radiusMeters, signal) => {
      signals.push(signal);
      controller.abort();
      return places(20);
    };

    await expect(sweep(origin, 1000, nearby, controller.signal)).rejects.toThrow();
    expect(signals).toEqual([controller.signal]);
  });
});
