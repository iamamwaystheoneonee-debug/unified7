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
  status: 'operational' | 'degraded' | 'maintenance' | 'connected' | 'configured' | 'unconfigured' | 'unverified' | 'not_integrated';
  capability?: string;
  lastChecked: number;
}

type GatewayHealthOptions = {
  env?: NodeJS.ProcessEnv;
  fetchShakepayStatus?: typeof fetchShakepayStatus;
};

function configured(values: Array<string | undefined>): boolean {
  return values.every((value) => Boolean(value?.trim()));
}

export async function checkAllNonStripeGateways(options: GatewayHealthOptions = {}): Promise<GatewayHealthStatus[]> {
  const env = options.env || process.env;
  const now = Date.now();
  const statuses: GatewayHealthStatus[] = [
    {
      gateway: 'stripe', category: 'banking', endpoint: '/api/stripe',
      status: configured([env.STRIPE_SECRET_KEY]) ? 'configured' : 'unconfigured',
      capability: 'PaymentIntent creation is live when configured; bank payout is fail-closed.',
      lastChecked: now
    },
    {
      gateway: 'plaid', category: 'banking', endpoint: 'https://production.plaid.com/v2',
      status: configured([env.PLAID_CLIENT_ID, env.PLAID_SECRET]) ? 'configured' : 'unconfigured',
      capability: 'Account linking and Plaid ACH execution routes are fail-closed.',
      lastChecked: now
    },
    { gateway: 'binance', category: 'crypto_exchange', endpoint: 'https://api.binance.com/api/v3', status: 'unverified', lastChecked: now },
    { gateway: 'kraken', category: 'crypto_exchange', endpoint: 'https://api.kraken.com/0',
      status: configured([
        env.KRAKEN_READONLY_API_KEY || env.KRAKEN_API_KEY,
        env.KRAKEN_READONLY_API_SECRET || env.KRAKEN_API_SECRET
      ]) ? 'configured' : 'unconfigured',
      capability: 'Read-only balance observation; exchange trading routes are fail-closed.',
      lastChecked: now },
    { gateway: 'cryptocom', category: 'crypto_exchange', endpoint: 'https://api.crypto.com/v2', status: 'unverified', lastChecked: now },
    { gateway: 'okx', category: 'crypto_exchange', endpoint: 'https://www.okx.com/api/v5', status: 'unverified', lastChecked: now },
    { gateway: 'gemini', category: 'crypto_exchange', endpoint: 'https://api.gemini.com/v1', status: 'unverified', lastChecked: now },
    {
      gateway: 'circle',
      category: 'banking',
      endpoint: 'https://api.circle.com/v1/w3s',
      status: configured([env.CIRCLE_PRODUCTION_API_KEY, env.CIRCLE_PRODUCTION_WALLET_ID]) ? 'configured' : 'unconfigured',
      capability: 'Production wallet balance reads and authenticated settlement lookup only; no send is initiated.',
      lastChecked: now,
    },
    { gateway: 'coinbase', category: 'crypto_exchange', endpoint: 'https://api.developer.coinbase.com',
      status: configured([
        env.COINBASE_READONLY_API_KEY_ID || env.COINBASE_API_KEY_ID || env.CDP_API_KEY_NAME,
        env.COINBASE_READONLY_API_SECRET_RAW || env.COINBASE_API_SECRET_RAW || env.CDP_API_KEY_PRIVATE_KEY
      ]) ? 'configured' : 'unconfigured',
      capability: 'Permission-checked read-only balance observation; trade and send routes are fail-closed.',
      lastChecked: now },
    { gateway: 'transak', category: 'on_ramp', endpoint: 'https://api.transak.com/api/v2', status: 'unverified', lastChecked: now },
    { gateway: 'moonpay', category: 'on_ramp', endpoint: 'https://api.moonpay.com/v3', status: 'unverified', lastChecked: now },
    { gateway: 'wise', category: 'remittance', endpoint: 'https://api.wise.com/v3',
      status: configured([
        env.WISE_PROFILE_ID,
        env.WISE_API_TOKEN || env.WISE_ALL_ACCESS_KEY || env.WISE_PERSONAL_TOKEN || env.WISE_ACCESS_TOKEN
      ]) ? 'configured' : 'unconfigured',
      capability: 'Owner-bound live provider operations exist; health reporting performs no Wise request.',
      lastChecked: now },
    {
      gateway: 'bank_settlement', category: 'banking', endpoint: '/api/settlement',
      status: 'not_integrated',
      capability: 'Generated bank instructions are not submitted; external settlement is not verified.',
      lastChecked: now
    },
  ];

  try {
    const shakepaySummary = await (options.fetchShakepayStatus || fetchShakepayStatus)();
    statuses.push({
      gateway: 'shakepay',
      category: 'status_feed',
      endpoint: 'https://status.shakepay.com/api/v2/summary.json',
      status: shakepaySummary.status?.indicator === 'none' ? 'operational' : 'degraded',
      lastChecked: now,
    });
  } catch (e) {
    statuses.push({
      gateway: 'shakepay',
      category: 'status_feed',
      endpoint: 'https://status.shakepay.com/api/v2/summary.json',
      status: 'degraded',
      lastChecked: now,
    });
  }

  return statuses;
}
