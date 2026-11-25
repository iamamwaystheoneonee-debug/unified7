import { Router } from 'express';

export const interacRouter = Router();

interacRouter.get('/principal', (_req, res) => res.status(503).json({
  success: false, status: 'INTERAC_PROVIDER_NOT_CONNECTED',
  participantRegistrationVerified: false, accountLinkVerified: false,
  error: 'INTERAC_MEMBER_API_ADAPTER_REQUIRED'
}));

interacRouter.get('/history', (_req, res) => res.status(503).json({
  success: false, source: 'UNAVAILABLE', data: [],
  externalTransactionsVerified: false,
  error: 'INTERAC_TRANSACTION_HISTORY_ADAPTER_REQUIRED'
}));

interacRouter.post('/direct-deposit', (_req, res) => res.status(503).json({
  success: false, executed: false, ledgerMutation: false,
  error: 'INTERAC_DIRECT_DEPOSIT_ADAPTER_REQUIRED',
  message: 'No Interac member-authorized deposit API request was made. No ledger entry or settlement receipt was created.'
}));

interacRouter.post('/send', (_req, res) => res.status(503).json({
  success: false, executed: false, ledgerMutation: false,
  error: 'INTERAC_ETRANSFER_ADAPTER_REQUIRED',
  message: 'No authenticated Interac e-Transfer request was made. No recipient was paid and no ledger entry was created.'
}));
