import express from 'express';

export const settlementCallbackRouter = express.Router();

settlementCallbackRouter.post('/callback', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'PROVIDER_CALLBACK_NOT_CONFIGURED',
    message: 'This generic callback is not connected to a provider-specific signature verifier. No transaction or ledger state was changed.'
  });
});
