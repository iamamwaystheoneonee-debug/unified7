/**
 * Interac route module.
 *
 * This module deliberately contains no local settlement simulator. All transfer
 * execution and incoming-credit routes remain unavailable until a real,
 * authenticated Interac participant adapter and signed webhook contract exist.
 */
import { Router } from 'express';

export const interacRouter = Router();

const notConfigured = (_req: any, res: any) => res.status(503).json({
  success: false,
  status: 'NOT_EXECUTED',
  error: 'INTERAC_PROVIDER_ADAPTER_NOT_CONFIGURED',
  externalRequestSent: false,
  ledgerChanged: false
});

interacRouter.get('/principal', notConfigured);
interacRouter.get('/history', notConfigured);
interacRouter.post('/direct-deposit', notConfigured);
interacRouter.post('/send', notConfigured);
