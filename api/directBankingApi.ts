import express from 'express';

export const directBankingRouter = express.Router();

/**
 * Provider-backed account status is intentionally unavailable until a signed,
 * authenticated Manulife/Open Banking adapter returns a fresh provider response.
 */
directBankingRouter.get('/manulife/live-account', (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'PROVIDER_SYNC_NOT_CONFIGURED',
    externalVerification: 'NOT_PERFORMED',
    balance: null,
    message: 'No live Manulife balance or account status is asserted by local metadata.'
  });
});

/**
 * A local ledger insert is not a bank deposit. Do not create a completed
 * transaction until an authorized provider adapter accepts and confirms it.
 */
directBankingRouter.post('/direct-deposit', (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'NOT_EXECUTED',
    error: 'DIRECT_DEPOSIT_PROVIDER_ADAPTER_NOT_CONFIGURED',
    ledgerChanged: false,
    externalRequestSent: false,
    message: 'No deposit, bank instruction, ledger credit, or notification was created.'
  });
});

directBankingRouter.get('/linked-institutions', (_req, res) => {
  return res.json({
    success: true,
    externalVerification: 'NOT_PERFORMED',
    primaryInstitution: {
      id: 'inst_manulife',
      name: 'Manulife Bank of Canada',
      transit: '05012',
      institutionNumber: '540',
      accountNumber: '1815740',
      type: 'Primary Chequing',
      status: 'ACCOUNT_METADATA_ONLY'
    },
    linkedBanks: [
      { id: 'bank_rbc', name: 'Royal Bank of Canada (RBC)', status: 'DIRECTORY_METADATA_ONLY' },
      { id: 'bank_td', name: 'TD Canada Trust', status: 'DIRECTORY_METADATA_ONLY' },
      { id: 'bank_bmo', name: 'Bank of Montreal (BMO)', status: 'DIRECTORY_METADATA_ONLY' }
    ]
  });
});
