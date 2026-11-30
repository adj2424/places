import type { Express } from 'express';
import type { Logger } from '../../shared/logging/logger.js';
import { HistoryUnavailable } from '../domain/history.js';
import type { HistoryService } from '../domain/port.js';

export function registerHistoryRoutes(app: Express, history: HistoryService, logger: Logger): void {
  app.get('/search-history', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      res.json({ records: await history.list() });
    } catch (error) {
      if (error instanceof HistoryUnavailable) {
        logger.warn(error.diagnostics, 'search history could not be loaded');
        res.status(502).json({ error: 'search history unavailable' });
      } else {
        res.status(500).json({ error: 'unknown error' });
      }
    }
  });
}

