/**
 * Sovereign Universal Gateway API Router
 * Aggregates gateway configuration and provider evidence without overstating connectivity.
 */
import express from 'express';
import { secretsManager } from '../src/lib/secrets-manager.js';
import { verifyStripeWebhookSignature } from '../src/lib/stripe-webhook-signature.js';
import { WiseAuthProvider } from '../src/lib/wise-auth-provider.js';
import { getIntegrationEnvironment, environmentSecretKey } from '../src/lib/integration-environment.js';

export const universalGatewayRouter = express.Router();

type RawBodyRequest = express.Request & { rawBody?: Buffer };


/**
 * GET /api/sovereign/universal/gateway-status
 * Reports server-side credential presence for configured providers and performs
 * authenticated read-only probes only for providers with implemented adapters.
 */
universalGatewayRouter.get('/gateway-status', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  // Every provider credential is environment-scoped. Missing environment is a hard failure.
  let environment: ReturnType<typeof getIntegrationEnvironment>;
  try { environment = getIntegrationEnvironment(); }
  catch { return res.status(503).json({ success: false, error: 'INTEGRATION_ENVIRONMENT_REQUIRED', gateways: [] }); }
  await secretsManager.initializeOnStartup();
  const secret = (key: string) => secretsManager.getSecret(environmentSecretKey(key, environment));
  const [
    fednowCertificate,
    lynxParticipantSecret,
    swiftSignerKey,
    interacHmacSecret,
    fintracReportingSecret,
    stripeSecretFromVault,
    wiseApiToken,
    wiseClientId,
    wiseClientSecret,
    coinbaseKeyId,
    coinbaseSecret,
    cdpKeyName,
    cdpPrivateKey,
    krakenApiKey,
    krakenApiSecret,
    plaidClientId,
    plaidSecret,
    transakApiKey,
    geminiApiKey,
    moonpayApiKey,
    kilnApiToken,
    btcRpcUrl,
    atmApiUrl,
    atmApiKey,
    atmMerchantId,
    atmWebhookSecret,
    hsmPartitionPin,
    nitroRoleArn,
    taprootMasterXprv,
    interacWebhookSecret,
    stripeWebhookSecret,
    mailerSendApiKey,
    twilioAccountSid,
    twilioAuthToken,
    smtpHost,
    smtpUser,
    smtpPass,
    googleWalletIssuerId,
    tsl3HardwareId,
    ethereumRpcUrl,
    walletPrivateKey,
    btcSigningWif
  ] = await Promise.all([
    secret('FEDNOW_MTLS_CERTIFICATE_B64'),
    secret('BOC_LYNX_PARTICIPANT_SECRET'),
    secret('SWIFT_SAG_PRIVATE_SIGNER_KEY'),
    secret('INTERAC_BULK_HMAC_SECRET'),
    secret('FINTRAC_LVTR_REPORTING_SECRET'),
    secret('STRIPE_SECRET_KEY'),
    secret('WISE_API_TOKEN'),
    secret('WISE_CLIENT_ID'),
    secret('WISE_CLIENT_SECRET'),
    secret('COINBASE_API_KEY_ID'),
    secret('COINBASE_API_SECRET_RAW'),
    secret('CDP_API_KEY_NAME'),
    secret('CDP_API_KEY_PRIVATE_KEY'),
    secret('KRAKEN_API_KEY'),
    secret('KRAKEN_API_SECRET'),
    secret('PLAID_CLIENT_ID'),
    secret('PLAID_SECRET'),
    secret('TRANSAK_API_KEY'),
    secret('GEMINI_API_KEY'),
    secret('MOONPAY_API_KEY'),
    secret('KILN_API_TOKEN'),
    secret('BTC_RPC_URL'),
    secret('ATM_PROVIDER_API_URL'),
    secret('ATM_PROVIDER_API_KEY'),
    secret('ATM_PROVIDER_MERCHANT_ID'),
    secret('ATM_PROVIDER_WEBHOOK_SECRET'),
    secret('FIPS_HSM_PARTITION_PIN'),
    secret('NITRO_ENCLAVE_ROLE_ARN'),
    secret('TAPROOT_MUSIG2_MASTER_XPRV'),
    secret('INTERAC_WEBHOOK_SECRET'),
    secret('STRIPE_WEBHOOK_SECRET'),
    secret('MAILERSEND_API_KEY'),
    secret('TWILIO_ACCOUNT_SID'),
    secret('TWILIO_AUTH_TOKEN'),
    secret('SMTP_HOST'),
    secret('SMTP_USER'),
    secret('SMTP_PASS'),
    secret('GOOGLE_WALLET_ISSUER_ID'),
    secret('TSL3_HARDWARE_ID'),
    secret('ETHEREUM_RPC_URL'),
    secret('MARSHALL_WALLET_PRIVATE_KEY'),
    secret('BTC_SIGNING_WIF')
  ]);
  const configuredWise = Boolean(wiseApiToken || (wiseClientId && wiseClientSecret));
  const gateways = [
    { id: 'fednow', name: 'FedNow mTLS', credentialConfigured: Boolean(fednowCertificate), status: fednowCertificate ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'lynx', name: 'Payments Canada Lynx RTGS', credentialConfigured: Boolean(lynxParticipantSecret), status: lynxParticipantSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'swift', name: 'SWIFT Alliance Gateway', credentialConfigured: Boolean(swiftSignerKey), status: swiftSignerKey ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'interac', name: 'Interac Bulk Settlement', credentialConfigured: Boolean(interacHmacSecret), status: interacHmacSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'fintrac', name: 'FINTRAC / FinCEN Reporting', credentialConfigured: Boolean(fintracReportingSecret), status: fintracReportingSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'wise', name: 'Wise Multi-Currency API', credentialConfigured: configuredWise, status: configuredWise ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'stripe', name: 'Stripe Treasury / Payouts', credentialConfigured: Boolean(String(stripeSecretFromVault || '').trim()), status: stripeSecretFromVault ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'stripe_webhook', name: 'Stripe Webhook Signature Verification', credentialConfigured: Boolean(stripeWebhookSecret), status: stripeWebhookSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'coinbase_exchange', name: 'Coinbase Exchange API', credentialConfigured: Boolean(coinbaseKeyId && coinbaseSecret), status: coinbaseKeyId && coinbaseSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'coinbase_cdp', name: 'Coinbase Developer Platform', credentialConfigured: Boolean(cdpKeyName && cdpPrivateKey), status: cdpKeyName && cdpPrivateKey ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'kraken', name: 'Kraken Exchange API', credentialConfigured: Boolean(krakenApiKey && krakenApiSecret), status: krakenApiKey && krakenApiSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'plaid', name: 'Plaid Financial Data API', credentialConfigured: Boolean(plaidClientId && plaidSecret), status: plaidClientId && plaidSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'transak', name: 'Transak On/Off-Ramp API', credentialConfigured: Boolean(transakApiKey), status: transakApiKey ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'gemini', name: 'Google Gemini AI API', credentialConfigured: Boolean(geminiApiKey), status: geminiApiKey ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'moonpay', name: 'MoonPay API', credentialConfigured: Boolean(moonpayApiKey), status: moonpayApiKey ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'kiln', name: 'Kiln Staking API', credentialConfigured: Boolean(kilnApiToken), status: kilnApiToken ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'bitcoin_rpc', name: 'Bitcoin Core RPC', credentialConfigured: Boolean(btcRpcUrl), status: btcRpcUrl ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'atm_provider', name: 'ATM Network Provider', credentialConfigured: Boolean(atmApiUrl && atmApiKey && atmMerchantId && atmWebhookSecret), status: atmApiUrl && atmApiKey && atmMerchantId && atmWebhookSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'fips_hsm', name: 'FIPS HSM Partition', credentialConfigured: Boolean(hsmPartitionPin), status: hsmPartitionPin ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'nitro_enclave', name: 'AWS Nitro Enclave Role', credentialConfigured: Boolean(nitroRoleArn), status: nitroRoleArn ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'taproot_signing', name: 'Taproot MuSig2 Signing Material', credentialConfigured: Boolean(taprootMasterXprv), status: taprootMasterXprv ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'interac_webhook', name: 'Interac Webhook Signature', credentialConfigured: Boolean(interacWebhookSecret || interacHmacSecret), status: interacWebhookSecret || interacHmacSecret ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'email_dispatch', name: 'MailerSend / SMTP Email', credentialConfigured: Boolean(mailerSendApiKey || (smtpHost && smtpUser && smtpPass)), status: mailerSendApiKey || (smtpHost && smtpUser && smtpPass) ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'twilio_sms', name: 'Twilio SMS', credentialConfigured: Boolean(twilioAccountSid && twilioAuthToken), status: twilioAccountSid && twilioAuthToken ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'google_wallet', name: 'Google Wallet Issuer', credentialConfigured: Boolean(googleWalletIssuerId), status: googleWalletIssuerId ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'tsl3_hardware', name: 'TSL-3 Hardware Watchdog', credentialConfigured: Boolean(tsl3HardwareId), status: tsl3HardwareId ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'ethereum_rpc', name: 'Ethereum JSON-RPC', credentialConfigured: Boolean(ethereumRpcUrl), status: ethereumRpcUrl ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'wallet_signing_material', name: 'EVM Wallet Signing Material', credentialConfigured: Boolean(walletPrivateKey), status: walletPrivateKey ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false },
    { id: 'bitcoin_signing_material', name: 'Bitcoin Signing Material', credentialConfigured: Boolean(btcSigningWif), status: btcSigningWif ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED', authenticated: false }
  ];

  const wise = gateways.find(gateway => gateway.id === 'wise');
  if (wise?.credentialConfigured) {
    try {
      const auth = new WiseAuthProvider(wiseApiToken, environment === 'test');
      const accessToken = await auth.getAccessToken();
      const baseUrl = environment === 'test'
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
    environment,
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
  res.setHeader('Cache-Control', 'no-store, private');
  try {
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
  } catch {
    return res.status(503).json({ success: false, error: 'SECRETS_INVENTORY_UNAVAILABLE' });
  }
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
universalGatewayRouter.post('/stripe-webhook-verify', async (req, res) => {
  let scopedWebhookSecret = '';
  try {
    const environment = getIntegrationEnvironment();
    scopedWebhookSecret = await secretsManager.getSecret(environmentSecretKey('STRIPE_WEBHOOK_SECRET', environment));
  } catch {
    return res.status(503).json({ success: false, signatureVerified: false, error: 'INTEGRATION_ENVIRONMENT_REQUIRED' });
  }
  const result = verifyStripeWebhookSignature({
    secret: scopedWebhookSecret,
    rawBody: (req as RawBodyRequest).rawBody,
    signatureHeader: req.header('stripe-signature')
  });
  if (!result.valid) {
    const status = result.reason === 'INTEGRATION_ENVIRONMENT_REQUIRED' || result.reason === 'WEBHOOK_SECRET_NOT_CONFIGURED' ? 503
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
