import type { NewSearchRecord, SearchRecord } from './history.js';

export interface HistoryService {
  list(): Promise<SearchRecord[]>;
  save(record: NewSearchRecord): Promise<SearchRecord>;
}

export interface HistoryStore {
  list(): Promise<SearchRecord[]>;
  insert(record: NewSearchRecord): Promise<void>;
}
