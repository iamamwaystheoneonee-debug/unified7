import express from 'express';

export const directBankingRouter = express.Router();

directBankingRouter.get('/manulife/live-account', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'MANULIFE_CONNECTION_UNVERIFIED',
    message: 'No authenticated Manulife account-data adapter is connected. No balance or account status is available.'
  });
});

directBankingRouter.post('/direct-deposit', (req, res) => {
  const amount = Number(req.body?.amountCad);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'INVALID_AMOUNT', message: 'Amount CAD must be a positive number.' });
  }

  return res.status(501).json({
    success: false,
    error: 'MANULIFE_DEPOSIT_NOT_CONNECTED',
    message: 'No verified Manulife payment adapter is connected. No transfer was submitted and no ledger entry was created.'
  });
});

directBankingRouter.get('/linked-institutions', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'BANK_CONNECTIONS_UNVERIFIED',
    message: 'No authenticated banking-connection provider is connected. No institution connection status is available.'
  });
});
