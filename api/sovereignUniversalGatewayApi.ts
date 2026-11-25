/**
 * Sovereign Universal Gateway API Router
 * Aggregates gateway configuration and provider evidence without overstating connectivity.
 */
import express from 'express';
import crypto from 'crypto';
import { WiseAuthProvider } from '../src/lib/wise-auth-provider.js';
import { getWiseApiToken, getWiseClientId, getWiseClientSecret } from '../src/lib/wise-env.js';

export const universalGatewayRouter = express.Router();

type RawBodyRequest = express.Request & { rawBody?: Buffer };

function verifyStripeSignature(req: RawBodyRequest): { valid: boolean; reason?: string; timestamp?: number } {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return { valid: false, reason: 'WEBHOOK_SECRET_NOT_CONFIGURED' };

  const rawBody = req.rawBody;
  if (!Buffer.isBuffer(rawBody)) return { valid: false, reason: 'RAW_REQUEST_BODY_UNAVAILABLE' };

  const signatureHeader = req.header('stripe-signature');
  if (!signatureHeader) return { valid: false, reason: 'STRIPE_SIGNATURE_HEADER_MISSING' };

  let timestamp: number | undefined;
  const signatures: string[] = [];
  for (const part of signatureHeader.split(',')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === 't' && /^\d+$/.test(value)) timestamp = Number(value);
    if (key === 'v1' && /^[a-f0-9]{64}$/i.test(value)) signatures.push(value);
  }

  if (!timestamp || !Number.isSafeInteger(timestamp) || signatures.length === 0) {
    return { valid: false, reason: 'STRIPE_SIGNATURE_HEADER_MALFORMED' };
  }

  // Stripe signs "<timestamp>.<exact raw request bytes>"; parsed JSON must never be used.
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (ageSeconds > 300) return { valid: false, reason: 'STRIPE_SIGNATURE_TIMESTAMP_OUT_OF_TOLERANCE', timestamp };

  const expected = crypto.createHmac('sha256', secret)
    .update(String(timestamp))
    .update('.')
    .update(rawBody)
    .digest();

  const valid = signatures.some((candidate) => {
    const supplied = Buffer.from(candidate, 'hex');
    return supplied.length === expected.length && crypto.timingSafeEqual(expected, supplied);
  });
  return valid ? { valid: true, timestamp } : { valid: false, reason: 'STRIPE_SIGNATURE_MISMATCH', timestamp };
}

/**
 * GET /api/sovereign/universal/gateway-status
 * Reports server-side credential presence only, never provider authentication.
 */
universalGatewayRouter.get('/gateway-status', async (_req, res) => {
  const configured = (key: string) => Boolean(String(process.env[key] || '').trim());
  const configuredWise = Boolean(getWiseApiToken() || (getWiseClientId() && getWiseClientSecret()));
  const gateways = [
    { id: 'fednow', name: 'FedNow mTLS', credentialConfigured: configured('FEDNOW_MTLS_CERTIFICATE_B64'), status: configured('FEDNOW_MTLS_CERTIFICATE_B64') ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'lynx', name: 'Payments Canada Lynx RTGS', credentialConfigured: configured('BOC_LYNX_PARTICIPANT_SECRET'), status: configured('BOC_LYNX_PARTICIPANT_SECRET') ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'swift', name: 'SWIFT Alliance Gateway', credentialConfigured: configured('SWIFT_SAG_PRIVATE_SIGNER_KEY'), status: configured('SWIFT_SAG_PRIVATE_SIGNER_KEY') ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'interac', name: 'Interac Bulk Settlement', credentialConfigured: configured('INTERAC_BULK_HMAC_SECRET'), status: configured('INTERAC_BULK_HMAC_SECRET') ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'fintrac', name: 'FINTRAC / FinCEN Reporting', credentialConfigured: configured('FINTRAC_LVTR_REPORTING_SECRET'), status: configured('FINTRAC_LVTR_REPORTING_SECRET') ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'wise', name: 'Wise Multi-Currency API', credentialConfigured: configuredWise, status: configuredWise ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'stripe', name: 'Stripe Treasury / Payouts', credentialConfigured: configured('STRIPE_SECRET_KEY'), status: configured('STRIPE_SECRET_KEY') ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false }
  ];

  const wise = gateways.find(gateway => gateway.id === 'wise');
  if (wise?.credentialConfigured) {
    try {
      const auth = new WiseAuthProvider(getWiseApiToken(), process.env.WISE_ENVIRONMENT === 'sandbox');
      const accessToken = await auth.getAccessToken();
      const baseUrl = process.env.WISE_ENVIRONMENT === 'sandbox'
        ? 'https://api.sandbox.wise.com'
        : 'https://api.wise.com';
      const response = await fetch(`${baseUrl}/v2/profiles`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(7000)
      });
      if (response.ok) {
        const profiles = await response.json();
        if (Array.isArray(profiles)) {
          wise.authenticated = true;
          wise.status = 'AUTHENTICATED';
          (wise as any).evidence = 'WISE_READ_ONLY_PROFILES_API';
          (wise as any).profileCount = profiles.length;
        } else {
          wise.status = 'DEGRADED';
        }
      } else if (response.status === 401 || response.status === 403) {
        wise.status = response.status === 401 ? 'AUTH_FAILED' : 'PERMISSION_DENIED';
      } else if (response.status === 429) {
        wise.status = 'DEGRADED';
      } else {
        wise.status = 'UNAVAILABLE';
      }
    } catch (error: any) {
      const message = String(error?.message || '');
      wise.status = /timeout|network|fetch/i.test(message) ? 'NETWORK_UNREACHABLE' : 'AUTH_FAILED';
    }
  }

  const stripe = gateways.find(gateway => gateway.id === 'stripe');
  const stripeSecret = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (stripe?.credentialConfigured && stripeSecret) {
    try {
      const response = await fetch('https://api.stripe.com/v1/account', {
        method: 'GET',
        headers: { Authorization: `Bearer ${stripeSecret}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(7000)
      });
      if (response.ok) {
        const account = await response.json() as { id?: string; country?: string; default_currency?: string };
        stripe.authenticated = true;
        stripe.status = 'AUTHENTICATED';
        (stripe as any).evidence = 'STRIPE_READ_ONLY_ACCOUNT_API';
        (stripe as any).accountCountry = account.country || null;
        (stripe as any).defaultCurrency = account.default_currency || null;
      } else if (response.status === 401) {
        stripe.status = 'AUTH_FAILED';
      } else if (response.status === 403) {
        stripe.status = 'PERMISSION_DENIED';
      } else if (response.status === 429) {
        stripe.status = 'DEGRADED';
      } else {
        stripe.status = 'UNAVAILABLE';
      }
    } catch (error: any) {
      const message = String(error?.message || '');
      stripe.status = /timeout|network|fetch/i.test(message) ? 'NETWORK_UNREACHABLE' : 'UNAVAILABLE';
    }
  }

  return res.json({
    success: true,
    systemName: 'UNIFIED7',
    timestamp: new Date().toISOString(),
    gateways,
    evidence: 'SERVER_CREDENTIAL_PRESENCE_AND_PROVIDER_READ_ONLY_CHECKS',
    note: 'A provider is marked AUTHENTICATED only after its read-only API responds successfully. No payment, transfer, filing, or ledger mutation is performed by this status check.'
  });
});

/**
 * POST /api/sovereign/universal/stripe-payout-webhook
 * Payout state remains unchanged until a verified event-processing adapter is configured.
 */
universalGatewayRouter.post('/stripe-payout-webhook', (_req, res) => {
  return res.status(503).json({
    success: false,
    status: 'NOT_PROCESSED',
    error: 'SIGNED_STRIPE_WEBHOOK_ADAPTER_NOT_CONFIGURED',
    ledgerChanged: false,
    notificationSent: false
  });
});

/**
 * GET /api/sovereign/universal/audit-report-stream
 * Reports only attestations actually loaded by the service.
 */
universalGatewayRouter.get('/audit-report-stream', (_req, res) => {
  return res.json({
    success: true,
    streamName: 'Sovereign Compliance & Audit Stream',
    activeAudits: [],
    status: 'NO_EXTERNAL_AUDIT_ATTESTATIONS_LOADED',
    timestamp: new Date().toISOString()
  });
});

/**
 * POST /api/sovereign/universal/stripe-webhook-verify
 * Verifies Stripe's timestamped v1 signature over the exact raw request body.
 * This endpoint verifies authenticity only; it does not process events or mutate a ledger.
 */
universalGatewayRouter.post('/stripe-webhook-verify', (req, res) => {
  const result = verifyStripeSignature(req as RawBodyRequest);
  if (!result.valid) {
    const status = result.reason === 'WEBHOOK_SECRET_NOT_CONFIGURED' ? 503
      : result.reason === 'RAW_REQUEST_BODY_UNAVAILABLE' ? 500 : 400;
    return res.status(status).json({
      success: false,
      signatureVerified: false,
      status: 'WEBHOOK_SIGNATURE_REJECTED',
      error: result.reason
    });
  }

  return res.json({
    success: true,
    signatureVerified: true,
    status: 'WEBHOOK_SIGNATURE_VALIDATED',
    timestamp: result.timestamp,
    eventProcessing: 'NOT_PERFORMED'
  });
});
