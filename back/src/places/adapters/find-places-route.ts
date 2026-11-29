import type { Express, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { HistoryUnavailable, type HistoryService } from '../../search-history/service/history-service.js';
import type { NewSearchRecord } from '../../search-history/domain/history.js';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import type { Logger } from '../../shared/logging/logger.js';
import { PrimaryTypes, type PrimaryType } from '../domain/google-places.js';
import type { PlacesSearchResult, PlacesService } from '../domain/port.js';
import type { Coordinates } from '../domain/coordinates.js';
import { mapFindPlacesError } from '../domain/errors.js';

type FindPlacesRequest = {
  address?: string;
  latitude?: number;
  longitude?: number;
  radiusMeters: number;
  primaryTypes?: PrimaryType[];
};

type FindPlacesResponse = {
  places: {
    id: string;
    name?: string;
    address?: string;
    phone?: string;
    types?: string[];
    primaryType?: string;
  }[];
  total: number;
  googlePlacesApiCalls: number;
};

const findPlacesRequestSchema = z
  .object({
    latitude: z.number().finite().min(-90).max(90).optional(),
    longitude: z.number().finite().min(-180).max(180).optional(),
    radiusMeters: z.number().finite().positive().max(50000),
    address: z.string().optional(),
    primaryTypes: z.array(z.enum(Object.keys(PrimaryTypes) as [PrimaryType, ...PrimaryType[]])).optional()
  })
  .superRefine((data, ctx) => {
    if (isAddressRequest(data) || isCoordinatesRequest(data)) {
      return;
    }

    const hasAddress = (data.address?.trim() ?? '').length > 0;
    const hasLatitude = data.latitude !== undefined;
    const hasLongitude = data.longitude !== undefined;

    if (hasAddress && (hasLatitude || hasLongitude)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['address'],
        message: 'both address and coordinates are provided'
      });
      return;
    }

    if (hasLatitude !== hasLongitude) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['latitude', 'longitude'],
        message: 'either address or coordinates are required'
      });
      return;
    }

    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [],
      message: 'neither address nor coordinates are provided'
    });
  }) satisfies z.ZodType<FindPlacesRequest>;

function isAddressRequest(data: FindPlacesRequest): boolean {
  return (data.address?.trim() ?? '').length > 0 && data.latitude === undefined && data.longitude === undefined;
}

function isCoordinatesRequest(data: FindPlacesRequest): boolean {
  return data.latitude !== undefined && data.longitude !== undefined && (data.address?.trim() ?? '').length === 0;
}

export function registerPlacesRoutes(app: Express, placesService: PlacesService, history: HistoryService, logger: Logger): void {
  app.post('/find-places', async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const started = performance.now();
    const parsedInput = findPlacesRequestSchema.safeParse(req.body);
    if (!parsedInput.success) {
      logger.error(
        {
          method: req.method,
          path: req.path,
          statusCode: 400,
          errors: parsedInput.error.issues
        },
        'invalid request'
      );
      res.status(400).json({
        error: parsedInput.error.issues
      });
      return;
    }

    const request = parsedInput.data;
    let coordinates: Coordinates;
    try {
      if (isAddressRequest(request)) {
        coordinates = await placesService.getCoordinatesByAddress(request.address!);
        logger.info({ coordinates }, 'address transformed to coordinates');
      } else {
        coordinates = { latitude: request.latitude!, longitude: request.longitude! };
      }
    } catch (error) {
      logger.error({ error }, 'error getting coordinates');
      const { status, body } = mapFindPlacesError(error);
      res.status(status).json(body);
      return;
    }

    if (res.destroyed) return;
    const { radiusMeters, primaryTypes = [] } = request;
    const searchContext = {
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      radiusMeters,
      primaryTypes
    };
    const cancellation = new AbortController();
    const onClose = () => cancellation.abort();
    res.once('close', onClose);
    try {
      logger.info(searchContext, 'places search request');
      const result = await placesService.getPlaces(
        coordinates, radiusMeters, primaryTypes, cancellation.signal
      );
      if (res.destroyed) return;
      const response = mapFindPlacesResponse(result);
      const origin = { lat: coordinates.latitude, lng: coordinates.longitude };
      const record = {
        key: randomUUID(),
        time: Date.now(),
        origin,
        radiusMeters,
        ids: response.places.map(place => place.id)
      };
      const outcome = await saveSearchHistory(history, record, logger);
      if (res.destroyed) return;
      res.status(200).json({ ...response, origin, history: outcome });
      logger.info(
        {
          ...searchContext,
          total: response.total,
          googlePlacesApiCalls: response.googlePlacesApiCalls,
          durationMs: performance.now() - started
        },
        'places search completed'
      );
    } catch (error) {
      if (res.destroyed) return;
      logger.error({ error }, 'error finding places');
      const { status, body } = mapFindPlacesError(error);
      res.status(status).json(body);
    } finally {
      res.off('close', onClose);
    }
  });
}

async function saveSearchHistory(history: HistoryService, record: NewSearchRecord, logger: Logger) {
  try {
    return { status: 'saved', record: await history.save(record) } as const;
  } catch (error) {
    const diagnostics = error instanceof HistoryUnavailable ? error.diagnostics : { reason: 'Unexpected history save failure' };
    logger.warn({ searchKey: record.key, ...diagnostics }, 'search history could not be saved');
    return { status: 'unavailable' } as const;
  }
}

function mapFindPlacesResponse({ places, googlePlacesApiCalls }: PlacesSearchResult): FindPlacesResponse {
  const ret = places.map(place => ({
    id: place.id,
    name: place.displayName?.text,
    address: place.formattedAddress,
    phone: place.nationalPhoneNumber,
    types: place.types,
    primaryType: place.primaryType
  }));
  return { places: ret, total: places.length, googlePlacesApiCalls };
}
