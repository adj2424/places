import type { Express } from 'express';
import type { Logger } from '../../shared/logging/logger.js';
import { HistoryUnavailable } from '../domain/errors.js';
import type { GooglePlace } from '../domain/google-places.js';
import type { SearchRecord } from '../domain/history.js';
import type { PlacesService } from '../domain/port.js';

export function registerHistoryRoutes(app: Express, placesService: PlacesService, logger: Logger): void {
  app.get('/search-history', async (_req, res) => {
    try {
      const records = await placesService.getSearchHistory();
      res.json({ records: records.map(mapSearchRecordResponse) });
    } catch (error) {
      if (error instanceof HistoryUnavailable) {
        logger.warn(error.diagnostics, 'search history could not be loaded');
        res.status(502).json({ error: 'search history unavailable' });
      } else {
        logger.error(
          { errorType: error instanceof Error ? error.name : typeof error },
          'unexpected search history read failure'
        );
        res.status(500).json({ error: 'unknown error' });
      }
    }
  });
}

export function mapSearchRecordResponse(record: SearchRecord) {
  return {
    key: record.searchKey,
    searchAddress: record.searchAddress,
    time: record.time.toISOString().slice(0, 10),
    radiusMeters: record.radiusMeters,
    origin: record.coordinates.latitude == null || record.coordinates.longitude == null
      ? null
      : { lat: record.coordinates.latitude, lng: record.coordinates.longitude },
    ids: record.places.map(place => place.id),
    places: record.places.map(mapPlaceResponse)
  };
}

export function mapPlaceResponse(place: GooglePlace) {
  return {
    id: place.id,
    name: place.displayName?.text,
    address: place.formattedAddress,
    phone: place.nationalPhoneNumber,
    types: place.types,
    primaryType: place.primaryType
  };
}
