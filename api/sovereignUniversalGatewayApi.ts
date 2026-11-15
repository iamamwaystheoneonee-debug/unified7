import express, { type Request, type Response } from 'express';
import { secretsManager } from '../src/lib/secrets-manager.js';

export const universalGatewayRouter = express.Router();

type VerifiedStripeEvent = {
  id: string;
  type: string;
};

async function verifyStripeEvent(req: Request, res: Response): Promise<VerifiedStripeEvent | null> {
  const signature = req.get('stripe-signature');
  const requestWithRawBody = req as Request & { rawBody?: Buffer };
  const rawBody = requestWithRawBody.rawBody ?? (Buffer.isBuffer(req.body) ? req.body : undefined);

  if (!signature || !rawBody) {
    res.status(400).json({ success: false, error: 'STRIPE_SIGNATURE_OR_RAW_BODY_MISSING' });
    return null;
  }

  let stripeSecretKey: string | null;
  let webhookSecret: string | null;
  try {
    [stripeSecretKey, webhookSecret] = await Promise.all([
      secretsManager.getSecret('STRIPE_SECRET_KEY'),
      secretsManager.getSecret('STRIPE_WEBHOOK_SECRET'),
    ]);
  } catch {
    res.status(503).json({ success: false, error: 'STRIPE_CONFIGURATION_UNAVAILABLE' });
    return null;
  }

  if (!stripeSecretKey || !webhookSecret) {
    res.status(503).json({ success: false, error: 'STRIPE_CONFIGURATION_MISSING' });
    return null;
  }

  try {
    const stripe = require('stripe')(stripeSecretKey);
    const event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret) as VerifiedStripeEvent;
    return event;
  } catch {
    res.status(400).json({ success: false, error: 'STRIPE_WEBHOOK_SIGNATURE_INVALID' });
    return null;
  }
}

universalGatewayRouter.get('/gateway-status', (_req, res) => {
  res.status(503).json({
    success: false,
    status: 'UNKNOWN',
    error: 'LIVE_PROVIDER_STATUS_UNVERIFIED',
  });
});

universalGatewayRouter.post('/stripe-payout-webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const event = await verifyStripeEvent(req, res);
  if (!event) return;

  res.status(503).json({
    success: false,
    error: 'STRIPE_PAYOUT_RECONCILIATION_UNAVAILABLE',
    eventType: event.type,
    message: 'The event was authenticated, but no payout or ledger state was changed.',
  });
});

universalGatewayRouter.get('/audit-report-stream', (_req, res) => {
  res.status(503).json({
    success: false,
    error: 'AUDIT_REPORT_NOT_CONNECTED',
  });
});

universalGatewayRouter.post('/stripe-webhook-verify', express.raw({ type: 'application/json' }), async (req, res) => {
  const event = await verifyStripeEvent(req, res);
  if (!event) return;

  res.json({
    success: true,
    signatureVerified: true,
    eventId: event.id,
    eventType: event.type,
  });
});

export default universalGatewayRouter;
