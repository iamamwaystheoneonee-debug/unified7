import express from 'express';

export const settlementCallbackRouter = express.Router();

/**
 * Provider callbacks are rejected until a provider-specific signature verifier,
 * raw-body verification, replay protection, and authoritative transaction lookup
 * are implemented. Caller-supplied fields must never mark a transfer settled.
 */
settlementCallbackRouter.post('/callback', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'SETTLEMENT_WEBHOOK_VERIFIER_UNAVAILABLE',
    message: 'No settlement state was changed. Provider-specific signature verification and external confirmation lookup are not configured.'
  });
});
