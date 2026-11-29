import { HistoryUnavailable, type HistoryStore, type NewSearchRecord, type SearchRecord } from '../domain/history.js';

export { HistoryUnavailable };

export class HistoryService {
  constructor(private readonly store?: HistoryStore) {}

  private get storage(): HistoryStore {
    if (!this.store) throw new HistoryUnavailable({ reason: 'Supabase client unavailable; check backend startup logs' });
    return this.store;
  }

  async list(): Promise<SearchRecord[]> {
    return this.storage.list();
  }

  async save(record: NewSearchRecord): Promise<SearchRecord> {
    return this.storage.save({ ...record, ids: [...new Set(record.ids)] });
  }
}
