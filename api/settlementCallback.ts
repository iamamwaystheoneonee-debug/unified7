import express from 'express';

export const settlementCallbackRouter = express.Router();

/**
 * Settlement callback is deliberately fail-closed until the provider's native
 * signature/mTLS contract, durable inbox, transaction matching, replay defense,
 * and reconciliation are implemented and verified.
 *
 * This endpoint must not treat caller-supplied status/reference fields as proof
 * of settlement or create synthetic clearing references, confirmations, seals,
 * ledger mutations, or receipt emails.
 */
settlementCallbackRouter.post('/callback', (_req, res) => {
  return res.status(503).json({
    error: 'SETTLEMENT_CALLBACK_NOT_CONFIGURED',
    status: 'NOT_EXECUTED',
    message: 'No provider-authenticated settlement callback is configured. No transaction, ledger, audit, or receipt state was changed.'
  });
});
