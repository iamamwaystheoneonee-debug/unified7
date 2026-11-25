/**
 * Sovereign Universal Gateway API Router
 * Aggregates gateway configuration and provider evidence without overstating connectivity.
 */
import express from 'express';
import { secretsManager } from '../src/lib/secrets-manager.js';
import { verifyStripeWebhookSignature } from '../src/lib/stripe-webhook-signature.js';
import { WiseAuthProvider } from '../src/lib/wise-auth-provider.js';
import { getWiseApiToken, getWiseClientId, getWiseClientSecret } from '../src/lib/wise-env.js';

export const universalGatewayRouter = express.Router();

type RawBodyRequest = express.Request & { rawBody?: Buffer };

function verifyStripeSignature(req: RawBodyRequest) {
  return verifyStripeWebhookSignature({
    secret: process.env.STRIPE_WEBHOOK_SECRET,
    rawBody: req.rawBody,
    signatureHeader: req.header('stripe-signature')
  });
}

/**
 * GET /api/sovereign/universal/gateway-status
 * Reports server-side credential presence only, never provider authentication.
 */
universalGatewayRouter.get('/gateway-status', async (_req, res) => {
  // Load the same server-side vault used by the application before checking
  // credentials. Do not require the UI to expose or re-enter secret values.
  await secretsManager.initializeOnStartup();
  const secret = (key: string) => secretsManager.getSecret(key);
  const [
    fednowCertificate,
    lynxParticipantSecret,
    swiftSignerKey,
    interacHmacSecret,
    fintracReportingSecret,
    stripeSecretFromVault
  ] = await Promise.all([
    secret('FEDNOW_MTLS_CERTIFICATE_B64'),
    secret('BOC_LYNX_PARTICIPANT_SECRET'),
    secret('SWIFT_SAG_PRIVATE_SIGNER_KEY'),
    secret('INTERAC_BULK_HMAC_SECRET'),
    secret('FINTRAC_LVTR_REPORTING_SECRET'),
    secret('STRIPE_SECRET_KEY')
  ]);
  const configured = (key: string) => Boolean(String(process.env[key] || '').trim());
  const configuredWise = Boolean(getWiseApiToken() || (getWiseClientId() && getWiseClientSecret()));
  const gateways = [
    { id: 'fednow', name: 'FedNow mTLS', credentialConfigured: Boolean(fednowCertificate), status: fednowCertificate ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'lynx', name: 'Payments Canada Lynx RTGS', credentialConfigured: Boolean(lynxParticipantSecret), status: lynxParticipantSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'swift', name: 'SWIFT Alliance Gateway', credentialConfigured: Boolean(swiftSignerKey), status: swiftSignerKey ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'interac', name: 'Interac Bulk Settlement', credentialConfigured: Boolean(interacHmacSecret), status: interacHmacSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'fintrac', name: 'FINTRAC / FinCEN Reporting', credentialConfigured: Boolean(fintracReportingSecret), status: fintracReportingSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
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
  const stripeSecret = String(stripeSecretFromVault || '').trim();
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
/**
 * GET /api/sovereign/universal/secrets/inventory
 * Authenticated metadata-only view of server-side secret availability.
 * Secret material is never returned to the browser.
 */
universalGatewayRouter.get('/secrets/inventory', async (_req, res) => {
  const inventory = await secretsManager.getSecretsInventory();
  return res.json({
    success: true,
    timestamp: new Date().toISOString(),
    secrets: inventory.map(item => ({
      name: item.name,
      configured: item.isMasked,
      source: item.source,
      lastRefreshedAt: item.lastRefreshedAt
    }))
  });
});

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
