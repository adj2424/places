export type SearchRecord = {
  key: string;
  time: number;
  origin: { lat: number; lng: number } | null;
  radiusMeters: number;
  ids: string[];
};

export type NewSearchRecord = SearchRecord & { origin: NonNullable<SearchRecord['origin']> };

export interface HistoryStore {
  list(): Promise<SearchRecord[]>;
  save(record: NewSearchRecord): Promise<SearchRecord>;
}

export class HistoryUnavailable extends Error {
  constructor(readonly diagnostics: { reason: string; operation?: string; status?: number; code?: string }) {
    super('Search history unavailable');
  }
}
