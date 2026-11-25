import { Router } from 'express';

export const cardRouter = Router();

cardRouter.get('/details', (_req, res) => res.status(503).json({
  success: false, cardDataVerified: false,
  error: 'ISSUER_CARD_API_NOT_CONNECTED',
  message: 'No issuer-authenticated card-details response is available.'
}));

cardRouter.get('/transactions', (_req, res) => res.status(503).json({
  success: false, data: [], cardTransactionsVerified: false,
  error: 'ISSUER_TRANSACTION_API_NOT_CONNECTED'
}));

cardRouter.post('/charge', (_req, res) => res.status(503).json({
  success: false, authorized: false, settled: false, ledgerMutation: false,
  error: 'CARD_NETWORK_PROCESSOR_NOT_CONNECTED',
  message: 'No Visa/Mastercard processor authorization was requested or received. No charge, cashback, or settlement was recorded.'
}));

cardRouter.post('/controls', (_req, res) => res.status(503).json({
  success: false, controlsUpdated: false,
  error: 'ISSUER_CARD_CONTROLS_API_NOT_CONNECTED',
  message: 'Card controls must be changed through the authenticated card issuer. No local-only control change was made.'
}));
