import express from 'express';

export const directBankingRouter = express.Router();

/**
 * GET /api/sovereign/banking/manulife/live-account
 * Manulife Bank Direct Online Banking Sync & Live Balance Endpoint
 */
directBankingRouter.get('/manulife/live-account', (_req, res) => {
  return res.status(503).json({
    success: false,
    bankConnectionVerified: false,
    balance: null,
    status: 'BANK_ADAPTER_NOT_CONFIGURED',
    dataSource: 'NO_BANK_OR_OPEN_BANKING_CONFIRMATION',
    message: 'No authenticated Manulife/Open Banking adapter is configured. No live balance is available from this endpoint.'
  });
});

/**
 * POST /api/sovereign/banking/direct-deposit
 * Initiates an Instant Direct Deposit to Manulife Bank or Any Linked Bank
 */
directBankingRouter.post('/direct-deposit', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'BANK_ADAPTER_NOT_CONFIGURED',
    status: 'NOT_SUBMITTED',
    ledgerChanged: false,
    externalSubmission: false,
    message: 'No authenticated bank payment adapter is configured. No deposit was submitted and no ledger entry was created.'
  });
});

/**
 * GET /api/sovereign/banking/linked-institutions
 * Linked Canadian Financial Institutions Directory
 */
directBankingRouter.get('/linked-institutions', (_req, res) => {
  return res.json({
    success: true,
    source: 'STATIC_DIRECTORY_NOT_PROVIDER_LINKED',
    primaryInstitution: {
      id: 'inst_manulife',
      name: 'Manulife Bank of Canada',
      status: 'CONFIGURATION_ONLY_NOT_VERIFIED'
    },
    linkedBanks: [
      { id: 'bank_rbc', name: 'Royal Bank of Canada (RBC)', status: 'UNVERIFIED_NOT_CONFIRMED' },
      { id: 'bank_td', name: 'TD Canada Trust', status: 'NOT_CONNECTED' },
      { id: 'bank_bmo', name: 'Bank of Montreal (BMO)', status: 'NOT_CONNECTED' }
    ]
  });
});
