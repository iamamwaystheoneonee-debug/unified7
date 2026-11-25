/**
 * Non-Stripe Gateways Health & Integration Audit Module
 * For mlaframboisemm-dotcom/unified
 * Covers Plaid, Shakepay, Binance, Kraken, Crypto.com, OKX, Gemini, Circle, Coinbase, Transak, MoonPay, Wise.
 */

import { fetchShakepayStatus } from './shakepay-integration.js';

export interface GatewayHealthStatus {
  gateway: string;
  category: 'banking' | 'crypto_exchange' | 'on_ramp' | 'remittance' | 'status_feed';
  endpoint: string;
  status: 'operational' | 'degraded' | 'maintenance' | 'connected' | 'unknown';
  lastChecked: number | null;
  evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE' | 'PUBLIC_STATUS_FEED_ONLY';
  accountConnectionVerified: false;
}

export async function checkAllNonStripeGateways(): Promise<GatewayHealthStatus[]> {
  const statuses: GatewayHealthStatus[] = [
    { gateway: 'plaid', category: 'banking', endpoint: 'https://production.plaid.com/v2', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'binance', category: 'crypto_exchange', endpoint: 'https://api.binance.com/api/v3', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'kraken', category: 'crypto_exchange', endpoint: 'https://api.kraken.com/0', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'cryptocom', category: 'crypto_exchange', endpoint: 'https://api.crypto.com/v2', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'okx', category: 'crypto_exchange', endpoint: 'https://www.okx.com/api/v5', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'gemini', category: 'crypto_exchange', endpoint: 'https://api.gemini.com/v1', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'circle', category: 'banking', endpoint: 'https://api.circle.com/v1', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'coinbase', category: 'crypto_exchange', endpoint: 'https://api.developer.coinbase.com', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'transak', category: 'on_ramp', endpoint: 'https://api.transak.com/api/v2', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'moonpay', category: 'on_ramp', endpoint: 'https://api.moonpay.com/v3', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
    { gateway: 'wise', category: 'remittance', endpoint: 'https://api.wise.com/v3', status: 'unknown', lastChecked: null, evidenceClass: 'NO_AUTHENTICATED_PROVIDER_PROBE', accountConnectionVerified: false },
  ];

  try {
    const shakepaySummary = await fetchShakepayStatus();
    statuses.push({
      gateway: 'shakepay',
      category: 'status_feed',
      endpoint: 'https://status.shakepay.com/api/v2/summary.json',
      status: shakepaySummary.status?.indicator === 'none' ? 'operational' : 'degraded',
      lastChecked: Date.now(),
      evidenceClass: 'PUBLIC_STATUS_FEED_ONLY',
      accountConnectionVerified: false,
    });
  } catch (e) {
    statuses.push({
      gateway: 'shakepay',
      category: 'status_feed',
      endpoint: 'https://status.shakepay.com/api/v2/summary.json',
      status: 'unknown',
      lastChecked: null,
      evidenceClass: 'PUBLIC_STATUS_FEED_ONLY',
      accountConnectionVerified: false,
    });
  }

  return statuses;
}
