/**
 * Universal gateway API.
 *
 * Provider status, payout events, and audit streams must be sourced from
 * provider-authenticated adapters. Until those adapters are registered and
 * independently reconciled, every endpoint fails closed without side effects.
 */
import express from 'express';

export const universalGatewayRouter = express.Router();

const unavailable = (_req: express.Request, res: express.Response) => {
  return res.status(503).json({
    success: false,
    error: 'PROVIDER_ADAPTER_NOT_CONFIGURED',
    message: 'No provider-authenticated gateway adapter is active. No payout, ledger, audit, or settlement state was changed.'
  });
};

universalGatewayRouter.get('/gateway-status', unavailable);
universalGatewayRouter.post('/stripe-payout-webhook', unavailable);
universalGatewayRouter.get('/audit-report-stream', unavailable);
universalGatewayRouter.post('/stripe-webhook-verify', unavailable);
