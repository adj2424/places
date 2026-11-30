import express, { type Express } from 'express';
import cors from 'cors';
import { SupabaseDb } from '../shared/db/supabase.js';
import { SupabaseHistoryStore } from '../history/adapters/supabase-history.js';
import { HistoryServiceImpl } from '../history/service/history-service.js';
import { registerHistoryRoutes } from '../history/adapters/history-route.js';
import { registerHealthRoutes } from '../health/adapters/health-routes.js';
import { HealthServiceImpl } from '../health/service/health-service.js';
import { registerPlacesRoutes } from '../places/adapters/find-places-route.js';
import { GooglePlacesHealthAdapter } from '../health/adapters/google-health.js';
import { GooglePlacesAdapter } from '../places/adapters/google.js';
import { GoogleGeocodingAdapter } from '../places/adapters/geocoding.js';
import { PlacesServiceImpl } from '../places/service/places-service.js';
import type { Config } from './config.js';
import type { Logger } from '../shared/logging/logger.js';

export function buildApp(config: Config, logger: Logger): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.server.corsOrigin }));
  app.use(express.json({ limit: '32kb' }));

  const healthLogger = logger.child({ component: 'health' });
  const placesLogger = logger.child({ component: 'places' });
  const supabaseLogger = logger.child({ component: 'supabase' });

  const googlePlacesHealthCheck = new GooglePlacesHealthAdapter(healthLogger);
  const healthService = new HealthServiceImpl(googlePlacesHealthCheck);

  const googlePlacesAdapter = new GooglePlacesAdapter(config.google, placesLogger);
  const geocodingAdapter = new GoogleGeocodingAdapter(config.google, placesLogger);
  const placesService = new PlacesServiceImpl(googlePlacesAdapter, geocodingAdapter);

  const db = new SupabaseDb(config.supabase);
  const historyStore = new SupabaseHistoryStore(db);
  const historyService = new HistoryServiceImpl(historyStore);

  registerHistoryRoutes(app, historyService, supabaseLogger);
  registerHealthRoutes(app, healthService, healthLogger);
  registerPlacesRoutes(
    app,
    placesService,
    historyService,
    placesLogger.child({ baseUrl: config.google.placesBaseUrl })
  );

  return app;
}

