/**
 * Non-Stripe gateway health evidence.
 *
 * A public endpoint/status feed is not proof that a customer account is
 * authenticated or connected. Providers without an implemented, safe
 * read-only check remain UNKNOWN instead of being reported as connected.
 */
import { fetchShakepayStatus } from './shakepay-integration.js';

export type GatewayHealthEvidence = 'NOT_CHECKED' | 'PUBLIC_STATUS_FEED';

export interface GatewayHealthStatus {
  gateway: string;
  category: 'banking' | 'crypto_exchange' | 'on_ramp' | 'remittance' | 'status_feed';
  endpoint: string;
  status: 'operational' | 'degraded' | 'maintenance' | 'connected' | 'unknown';
  authenticated: false;
  evidence: GatewayHealthEvidence;
  lastChecked: number;
}

export async function checkAllNonStripeGateways(): Promise<GatewayHealthStatus[]> {
  const now = Date.now();
  const statuses: GatewayHealthStatus[] = [
    { gateway: 'plaid', category: 'banking', endpoint: 'https://production.plaid.com/v2', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'binance', category: 'crypto_exchange', endpoint: 'https://api.binance.com/api/v3', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'kraken', category: 'crypto_exchange', endpoint: 'https://api.kraken.com/0', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'cryptocom', category: 'crypto_exchange', endpoint: 'https://api.crypto.com/v2', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'okx', category: 'crypto_exchange', endpoint: 'https://www.okx.com/api/v5', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'gemini', category: 'crypto_exchange', endpoint: 'https://api.gemini.com/v1', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'circle', category: 'banking', endpoint: 'https://api.circle.com/v1', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'coinbase', category: 'crypto_exchange', endpoint: 'https://api.developer.coinbase.com', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'transak', category: 'on_ramp', endpoint: 'https://api.transak.com/api/v2', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'moonpay', category: 'on_ramp', endpoint: 'https://api.moonpay.com/v3', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
    { gateway: 'wise', category: 'remittance', endpoint: 'https://api.wise.com/v3', status: 'unknown', authenticated: false, evidence: 'NOT_CHECKED', lastChecked: now },
  ];

  try {
    const shakepaySummary = await fetchShakepayStatus();
    statuses.push({
      gateway: 'shakepay',
      category: 'status_feed',
      endpoint: 'https://status.shakepay.com/api/v2/summary.json',
      status: shakepaySummary.status?.indicator === 'none' ? 'operational' : 'degraded',
      authenticated: false,
      evidence: 'PUBLIC_STATUS_FEED',
      lastChecked: Date.now(),
    });
  } catch {
    statuses.push({
      gateway: 'shakepay',
      category: 'status_feed',
      endpoint: 'https://status.shakepay.com/api/v2/summary.json',
      status: 'degraded',
      authenticated: false,
      evidence: 'PUBLIC_STATUS_FEED',
      lastChecked: Date.now(),
    });
  }

  return statuses;
}
