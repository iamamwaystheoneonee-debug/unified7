import { Router } from 'express';
import { rejectUnreconciledLiveExecution } from '../live-execution-gate';

export const interacRouter = Router();

interacRouter.get('/principal', (_req, res) => res.status(503).json({
  success: false,
  error: 'INTERAC_PROVIDER_NOT_CONNECTED',
  message: 'Interac membership and account details are not available from a verified provider.'
}));

interacRouter.get('/history', (_req, res) => res.status(503).json({
  success: false,
  error: 'INTERAC_HISTORY_UNAVAILABLE',
  message: 'No verified Interac settlement history is connected.'
}));

interacRouter.post('/direct-deposit', rejectUnreconciledLiveExecution('bank_deposit'));
interacRouter.post('/send', rejectUnreconciledLiveExecution('bank_withdrawal'));
