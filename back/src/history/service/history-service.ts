import type { NewSearchRecord, SearchRecord } from '../domain/history.js';
import type { HistoryService, HistoryStore } from '../domain/port.js';

const searchDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

function compareIds(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}

export class HistoryServiceImpl implements HistoryService {
  constructor(private readonly store: HistoryStore) {}

  async list(): Promise<SearchRecord[]> {
    const records = await this.store.list();
    return records.sort((a, b) => b.time - a.time || compareIds(a.key, b.key));
  }

  async save(record: NewSearchRecord): Promise<SearchRecord> {
    const search = {
      ...record,
      time: Date.parse(searchDay.format(record.time) + 'T00:00:00Z'),
      ids: [...new Set(record.ids)].sort(compareIds)
    };
    await this.store.insert(search);
    return search;
  }
}
