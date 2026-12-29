import { describe, it, expect } from 'vitest';
import { checkAllNonStripeGateways } from './non-stripe-gateways-health.js';

describe('Gateway configuration and execution boundaries', () => {
  it('does not claim providers are connected without authenticating them', async () => {
    const health = await checkAllNonStripeGateways({
      env: {},
      fetchShakepayStatus: async () => ({ status: { indicator: 'none' } }) as any
    });

    for (const gateway of ['stripe', 'plaid', 'wise', 'circle', 'coinbase', 'kraken']) {
      expect(health.find((entry) => entry.gateway === gateway)?.status).toBe('unconfigured');
    }
    expect(health.filter((entry) => entry.status === 'connected')).toEqual([]);
    expect(health.find((entry) => entry.gateway === 'bank_settlement')).toMatchObject({
      status: 'not_integrated',
      capability: expect.stringContaining('not submitted')
    });
  });

  it('reports credential presence separately from connectivity', async () => {
    const health = await checkAllNonStripeGateways({
      env: {
        STRIPE_SECRET_KEY: 'configured',
        PLAID_CLIENT_ID: 'configured',
        PLAID_SECRET: 'configured',
        WISE_PROFILE_ID: 'configured',
        WISE_API_TOKEN: 'configured',
        CIRCLE_PRODUCTION_API_KEY: 'configured',
        CIRCLE_PRODUCTION_WALLET_ID: 'configured',
        COINBASE_READONLY_API_KEY_ID: 'configured',
        COINBASE_READONLY_API_SECRET_RAW: 'configured',
        KRAKEN_READONLY_API_KEY: 'configured',
        KRAKEN_READONLY_API_SECRET: 'configured'
      },
      fetchShakepayStatus: async () => ({ status: { indicator: 'none' } }) as any
    });

    for (const gateway of ['stripe', 'plaid', 'wise', 'circle', 'coinbase', 'kraken']) {
      expect(health.find((entry) => entry.gateway === gateway)?.status).toBe('configured');
    }
    expect(health.find((entry) => entry.gateway === 'plaid')?.capability).toContain('fail-closed');
    expect(health.find((entry) => entry.gateway === 'circle')?.capability).toContain('no send');
  });

  it('does not report a status feed as operational when unavailable', async () => {
    const health = await checkAllNonStripeGateways({
      env: {},
      fetchShakepayStatus: async () => { throw new Error('offline'); }
    });
    expect(health.find((entry) => entry.gateway === 'shakepay')?.status).toBe('degraded');
  });
});
