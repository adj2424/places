import type { Express, Request, Response } from 'express';
import { mapPlaceResponse, mapSearchRecordResponse } from './history-route.js';
import { randomUUID } from 'node:crypto';
import type { SearchRecord } from '../domain/history.js';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import type { Logger } from '../../shared/logging/logger.js';
import { PrimaryTypes, type PrimaryType } from '../domain/google-places.js';
import type { PlacesSearchResult, PlacesService } from '../domain/port.js';
import type { Coordinates } from '../domain/coordinates.js';
import { mapFindPlacesError, mapSaveSearchHistoryError } from '../domain/errors.js';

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

export function registerPlacesRoutes(app: Express, placesService: PlacesService, logger: Logger): void {
  app.post('/find-places', async (req: Request, res: Response) => {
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
    let result: PlacesSearchResult;
    try {
      logger.info(searchContext, 'places search request');
      result = await placesService.getPlaces(coordinates, radiusMeters, primaryTypes, cancellation.signal);
      if (res.destroyed) return;
    } catch (error) {
      if (res.destroyed) return;
      logger.error({ error }, 'error finding places');
      const { status, body } = mapFindPlacesError(error);
      res.status(status).json(body);
      return;
    } finally {
      res.off('close', onClose);
    }

    const searchAddress = isAddressRequest(request)
      ? request.address
      : await placesService.getAddressByCoordinates(coordinates).catch(() => {
          logger.warn('saving search without a resolved address');
          return null;
        });

    const response = mapFindPlacesResponse(result);
    const record: SearchRecord = {
      searchKey: randomUUID(),
      time: new Date(),
      searchAddress: searchAddress,
      coordinates,
      radiusMeters,
      places: result.places
    };
    let history;
    try {
      const saved = await placesService.saveSearchHistory(record);
      history = {
        status: 'saved',
        record: mapSearchRecordResponse(saved)
      };
    } catch (error) {
      const mapped = mapSaveSearchHistoryError(error);
      logger.warn({ searchKey: record.searchKey, ...mapped.diagnostics }, 'search history could not be saved');
      history = mapped.history;
    }

    if (res.destroyed) return;
    res.status(200).json({ ...response, coordinates, history });
    logger.info(
      {
        ...searchContext,
        total: response.total,
        googlePlacesApiCalls: response.googlePlacesApiCalls,
        durationMs: performance.now() - started
      },
      'places search completed'
    );
  });
}

function mapFindPlacesResponse({ places, googlePlacesApiCalls }: PlacesSearchResult): FindPlacesResponse {
  return { places: places.map(mapPlaceResponse), total: places.length, googlePlacesApiCalls };
}
