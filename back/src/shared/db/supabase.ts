import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SupabaseConfig } from '../../composition/config.js';
import type { Logger } from '../logging/logger.js';

export function createSupabaseClient(config: SupabaseConfig | undefined, logger: Logger): SupabaseClient | undefined {
  if (!config?.url || !config.secretKey) {
    logger.warn({ hasProjectUrl: Boolean(config?.url), hasSecretKey: Boolean(config?.secretKey) }, 'missing Supabase client configuration');
    return undefined;
  }
  try {
    return createClient(config.url, config.secretKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  } catch {
    logger.warn('Supabase client setup failed; check the project HTTPS URL and backend key');
    return undefined;
  }
}
