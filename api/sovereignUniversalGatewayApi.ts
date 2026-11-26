/**
 * Sovereign Universal Gateway API Router
 * Aggregates live status and metrics across all internal ledgers and external payment rails
 * into a single unified telemetry endpoint.
 */
import express from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../src/db/ledger.js';

export const universalGatewayRouter = express.Router();

function requireGatewayAuth(req: any, res: any, next: any) {
  const authorization = String(req.headers?.authorization || '');
  let token = authorization.startsWith('Bearer ') ? authorization.substring(7).trim() : '';
  if (!token && typeof req.headers?.cookie === 'string') {
    const part = req.headers.cookie.split(';').map((item: string) => item.trim()).find((item: string) => item.startsWith('cb_session='));
    if (part) {
      try { token = decodeURIComponent(part.substring('cb_session='.length)); } catch { token = ''; }
    }
  }
  if (!token) return res.status(401).json({ success: false, error: 'UNAUTHORIZED_ACCESS' });
  const jwtSecret = String(process.env.JWT_SECRET || '').trim();
  if (jwtSecret.length < 32) return res.status(503).json({ success: false, error: 'AUTH_CONFIG_UNAVAILABLE' });
  let decoded: any;
  try { decoded = jwt.verify(token, jwtSecret) as any; } catch { return res.status(401).json({ success: false, error: 'INVALID_TOKEN' }); }
  const userId = String(decoded?.sub || '').trim();
  if (!userId) return res.status(401).json({ success: false, error: 'INVALID_TOKEN' });
  const users = db.execute('SELECT id, email, name FROM users WHERE id = ?', [userId]) as any[];
  if (!users || users.length !== 1) return res.status(401).json({ success: false, error: 'USER_NOT_FOUND' });
  req.user = { id: users[0].id, email: users[0].email, name: users[0].name };
  return next();
}

/**
 * GET /api/sovereign/universal/gateway-status
 * Master Unified Gateway Status & Telemetry Endpoint
 */
universalGatewayRouter.get('/gateway-status', requireGatewayAuth, (_req, res) => {
  const wiseConfigured = Boolean(process.env.WISE_PROFILE_ID && (process.env.WISE_API_TOKEN || process.env.WISE_ALL_ACCESS_KEY || process.env.WISE_PERSONAL_TOKEN || process.env.WISE_ACCESS_TOKEN));
  const wiseOwnerBound = Boolean(process.env.WISE_OWNER_USER_ID || process.env.WISE_OWNER_EMAIL || process.env.SOVEREIGN_OWNER_USER_ID || process.env.SOVEREIGN_OWNER_EMAIL);
  const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
  const evmConfigured = Boolean(process.env.EVM_RPC_URL_1 || process.env.EVM_RPC_URL_10 || process.env.EVM_RPC_URL_42161 || process.env.EVM_RPC_URL_8453);
  return res.json({
    success: true,
    systemName: 'Sovereign Wealth & Unified Finance Hub (UNIFIED7)',
    environment: process.env.NODE_ENV === 'production' ? 'production' : 'non-production',
    timestamp: new Date().toISOString(),
    status: 'CONFIGURATION_SUMMARY_NOT_HEALTHCHECKED',
    gateways: [
      { name: 'Wise Multi-Currency API', status: !wiseConfigured ? 'NOT_CONFIGURED' : wiseOwnerBound ? 'CREDENTIALS_PRESENT_NOT_HEALTHCHECKED' : 'CREDENTIALS_PRESENT_OWNER_BINDING_REQUIRED' },
      { name: 'Stripe Treasury', status: stripeConfigured ? 'CREDENTIALS_PRESENT_NOT_HEALTHCHECKED' : 'NOT_CONFIGURED' },
      { name: 'EVM RPC Matrix', status: evmConfigured ? 'RPC_ENDPOINTS_PRESENT_NOT_HEALTHCHECKED' : 'PUBLIC_FALLBACK_ONLY' },
      { name: 'Bitcoin Esplora', status: 'PUBLIC_READ_ONLY_ENDPOINT_CONFIGURED' },
      { name: 'Solana RPC', status: process.env.SOLANA_RPC_URL ? 'RPC_ENDPOINT_PRESENT_NOT_HEALTHCHECKED' : 'PUBLIC_FALLBACK_ONLY' }
    ],
    sensitiveAccountMetadata: 'OMITTED'
  });
});

/**
 * POST /api/sovereign/universal/stripe-payout-webhook
 * Universal Payout Webhook Handler for Stripe Treasury & Crypto Payouts
 */
universalGatewayRouter.post('/stripe-payout-webhook', (_req, res) => {
  return res.status(503).json({
    success: false, status: 'WEBHOOK_ADAPTER_NOT_CONFIGURED',
    message: 'No verified Stripe webhook signature adapter is active. No payout was recorded, emailed, or marked settled.'
  });
});

/**
 * GET /api/sovereign/universal/audit-report-stream
 * Real-Time Compliance Audit Event Stream
 */
universalGatewayRouter.get('/audit-report-stream', requireGatewayAuth, (req: any, res) => {
  const rows = db.execute(
    'SELECT action, timestamp, status FROM audit_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT 50',
    [req.user.id]
  ) as Array<Record<string, any>>;
  return res.json({
    success: true,
    streamName: 'Authenticated Account Audit Events',
    activeAudits: rows.map((row) => ({
      eventType: String(row.action || 'UNKNOWN'),
      timestamp: row.timestamp,
      status: String(row.status || 'UNKNOWN'),
      integrity: 'NOT_ASSERTED'
    })),
    timestamp: new Date().toISOString()
  });
});

/**
 * POST /api/sovereign/universal/stripe-webhook-verify
 * Cryptographically Verified Stripe Webhook Endpoint (SEC-10 Recommendation)
 */
universalGatewayRouter.post('/stripe-webhook-verify', (_req, res) => {
  return res.status(503).json({
    success: false, status: 'STRIPE_WEBHOOK_VERIFIER_NOT_CONFIGURED',
    signatureVerified: false,
    message: 'A Stripe SDK-backed signature verifier is required. No HMAC-only or test-secret fallback is accepted.'
  });
});
