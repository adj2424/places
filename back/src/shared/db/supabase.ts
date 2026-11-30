import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SupabaseConfig } from '../../composition/config.js';
import type { Logger } from '../logging/logger.js';

type Tables = Pick<SupabaseClient, 'from'>;
type Table = ReturnType<Tables['from']>;

export class SupabaseDb {
  private readonly tables: Tables;

  constructor(config: SupabaseConfig, logger: Logger) {
    this.tables = createClient(config.url, config.secretKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    }).schema('public');
    logger.info({ schema: 'public' }, 'Supabase client initialized');
  }

  reader(table: string): Pick<Table, 'select'> {
    return this.tables.from(table);
  }

  writer(table: string): Pick<Table, 'insert' | 'upsert' | 'update' | 'delete'> {
    return this.tables.from(table);
  }
}

