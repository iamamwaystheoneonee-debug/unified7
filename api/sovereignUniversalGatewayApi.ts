import express from 'express';
import { db } from '../src/db/ledger.js';
import { authenticateSession } from './custom-api.js';

export const universalGatewayRouter = express.Router();

function requireAuth(req: any, res: any, next: any) {
  if (!req.user) return res.status(401).json({ success: false, error: 'AUTHENTICATION_REQUIRED' });
  next();
}

/**
 * Credential presence is reported separately from authentication. This endpoint
 * performs no transfers and makes no claims about external settlement.
 */
universalGatewayRouter.get('/gateway-status', authenticateSession, requireAuth, (_req, res) => {
  const configured = (names: string[]) => names.some((name) => Boolean(String(process.env[name] || '').trim()));
  const gateways = [
    { name: 'Wise', status: configured(['WISE_API_TOKEN', 'WISE_ACCESS_TOKEN', 'WISE_CLIENT_ID']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Payments Canada Lynx', status: configured(['BOC_LYNX_PARTICIPANT_SECRET', 'LYNX_API_KEY']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Interac', status: configured(['INTERAC_API_KEY', 'INTERAC_BULK_HMAC_SECRET']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Ethereum RPC', status: configured(['ETHEREUM_RPC_URL', 'VITE_RPC_ETHEREUM']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Bitcoin RPC', status: configured(['BITCOIN_RPC_URL', 'BTC_RPC_URL']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { name: 'Stripe', status: configured(['STRIPE_SECRET_KEY']) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false }
  ];
  return res.json({
    success: true,
    systemName: 'UNIFIED7',
    environment: process.env.NODE_ENV || 'unknown',
    timestamp: new Date().toISOString(),
    gateways,
    note: 'Environment configuration is not provider authentication, capability verification, or settlement confirmation.'
  });
});

/**
 * Stripe payout callbacks are disabled until official Stripe signature
 * verification over the unmodified raw request body, replay protection, and
 * authoritative payout lookup are implemented.
 */
universalGatewayRouter.post('/stripe-payout-webhook', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'STRIPE_PAYOUT_WEBHOOK_VERIFIER_UNAVAILABLE',
    message: 'No payout status, ledger entry, or email confirmation was created.'
  });
});

universalGatewayRouter.get('/audit-report-stream', authenticateSession, requireAuth, (req: any, res) => {
  try {
    const logs = (db.execute('SELECT * FROM audit_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT 100', [String(req.user?.id || '')]) as any[]) || [];
    return res.json({
      success: true,
      streamName: 'UNIFIED7 Local Audit Records',
      source: 'LOCAL_DATABASE',
      externalVerification: 'NOT_PERFORMED',
      activeAudits: logs,
      timestamp: new Date().toISOString()
    });
  } catch {
    return res.status(503).json({
      success: false,
      error: 'LOCAL_AUDIT_STORE_UNAVAILABLE',
      externalVerification: 'NOT_PERFORMED'
    });
  }
});

/**
 * Do not synthesize an HMAC or use a test secret as proof of Stripe authenticity.
 * The dedicated Stripe SDK constructEvent verifier must be wired before enabling.
 */
universalGatewayRouter.post('/stripe-webhook-verify', express.raw({ type: 'application/json' }), (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'STRIPE_SIGNATURE_VERIFIER_UNAVAILABLE',
    signatureVerified: false,
    message: 'No Stripe webhook signature was accepted. Configure the official Stripe signing-secret verifier.'
  });
});
