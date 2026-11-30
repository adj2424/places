import { z } from 'zod';
import type { LogLevel } from '../shared/logging/logger.js';

export type Config = {
  server: {
    port: number;
    host?: string;
    corsOrigin: string;
  };
  log: {
    level: LogLevel;
  };
  google: GoogleConfig;
  supabase: SupabaseConfig;
};

export type GoogleConfig = {
  apiKey: string;
  placesBaseUrl: string;
  geocodingBaseUrl: string;
};

export type SupabaseConfig = {
  url: string;
  secretKey: string;
};

const configSchema = z.object({
  server: z.object({
    host: z.enum(['127.0.0.1', '::1']),
    port: z.coerce.number().int().positive(),
    corsOrigin: z.string().min(1)
  }),
  supabase: z.object({
    url: z.string().trim().url(),
    secretKey: z.string().trim().min(1)
  }),
  log: z.object({
    level: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  }),
  google: z.object({
    apiKey: z.string().min(1),
    placesBaseUrl: z.string().min(1),
    geocodingBaseUrl: z.string().min(1)
  })
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  try {
    return configSchema.parse({
      server: {
        host: env.HOST ?? '127.0.0.1',
        port: Number(env.PORT ?? 3001),
        corsOrigin: env.CORS_ORIGIN ?? 'http://localhost:3000'
      },
      supabase: { url: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY },
      log: {
        level: env.LOG_LEVEL ?? 'info'
      },
      google: {
        apiKey: env.GOOGLE_API_KEY,
        placesBaseUrl: env.GOOGLE_PLACES_BASE_URL,
        geocodingBaseUrl: env.GOOGLE_GEOCODING_BASE_URL
      }
    });
  } catch (error) {
    const errors = (error as z.ZodError).issues.map(issue => ({
      field: issue.path.join('.'),
      message: issue.message
    }));
    throw new Error(`${errors.map(error => `${error.field}: ${error.message}`).join(', ')}`);
  }
}

