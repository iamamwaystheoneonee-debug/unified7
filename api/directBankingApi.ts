import express from 'express';

export const directBankingRouter = express.Router();

// These endpoints intentionally remain unavailable until a bank-authorized,
// authenticated integration and verified account-link flow are configured.
directBankingRouter.get('/manulife/live-account', (_req, res) => res.status(503).json({
  success: false, status: 'NOT_CONNECTED', accountDataVerified: false,
  error: 'BANK_ADAPTER_NOT_CONNECTED',
  message: 'No authenticated Manulife/open-banking adapter is connected. No account number or balance is asserted.'
}));

directBankingRouter.post('/direct-deposit', (_req, res) => res.status(501).json({
  success: false, executed: false, ledgerMutation: false,
  error: 'BANK_TRANSFER_ADAPTER_NOT_CONNECTED',
  message: 'No bank-authorized deposit adapter is connected. No transfer, ledger entry, receipt, or notification was created.'
}));

directBankingRouter.get('/linked-institutions', (_req, res) => res.status(503).json({
  success: false, institutions: [], linkedAccountsVerified: false,
  status: 'NOT_CONNECTED',
  message: 'No authenticated account-link provider is connected. Institutions are not represented as linked.'
}));
