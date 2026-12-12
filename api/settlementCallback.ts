import express from 'express';

export const settlementCallbackRouter = express.Router();

/**
 * External settlement callbacks are disabled until provider-specific signature
 * verification and transaction-to-provider correlation are implemented.
 * Untrusted request bodies must never mark ledger transactions as settled.
 */
settlementCallbackRouter.post('/callback', (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'PROVIDER_WEBHOOK_VERIFICATION_NOT_CONFIGURED',
    ledgerMutation: false,
    externalSettlementStatus: 'NOT_VERIFIED',
    message: 'No provider-specific webhook signature verifier is connected. No transaction status, ledger entry, audit record, or receipt was changed.'
  });
});
