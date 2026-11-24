import express from 'express';

export const settlementCallbackRouter = express.Router();

/**
 * POST /api/settlement/callback
 *
 * Fail-closed placeholder until a provider-specific adapter is configured.
 * This endpoint must not accept caller-selected settlement states or manufacture
 * bank references. Each provider adapter must verify its native signature,
 * timestamp/replay window, event identity, transaction/amount/currency match,
 * and provider-side settlement state before mutating the ledger.
 */
settlementCallbackRouter.post('/callback', (_req, res) => {
  return res.status(503).json({
    error: 'SETTLEMENT_ADAPTER_NOT_CONFIGURED',
    message: 'No provider-authenticated settlement adapter is configured. No ledger state was changed.'
  });
});
