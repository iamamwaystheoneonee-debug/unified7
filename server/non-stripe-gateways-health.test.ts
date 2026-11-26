import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/coinbase-service.js', () => ({
  checkCoinbaseHealth: vi.fn(async () => ({
    isConfigured: false,
    isValid: false,
    keyType: 'invalid',
    error: 'not configured',
    accountsCount: 0
  }))
}));

vi.mock('../src/lib/wise-env.js', () => ({
  getWiseApiToken: vi.fn(() => '')
}));

vi.mock('./shakepay-integration.js', () => ({
  fetchShakepayStatus: vi.fn(async () => ({
    status: { indicator: 'none', description: 'All systems operational' },
    components: [],
    lastChecked: Date.now()
  }))
}));

import { checkAllNonStripeGateways } from './non-stripe-gateways-health.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Non-Stripe gateway health audit', () => {
  it('distinguishes public API reachability from authenticated account access', async () => {
    vi.stubEnv('PLAID_CLIENT_ID', '');
    vi.stubEnv('PLAID_SECRET', '');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));

    const health = await checkAllNonStripeGateways();
    expect(health).toHaveLength(12);

    const byName = Object.fromEntries(health.map(item => [item.gateway, item]));
    expect(byName.binance.status).toBe('API_REACHABLE');
    expect(byName.kraken.status).toBe('API_REACHABLE');
    expect(byName.okx.status).toBe('API_REACHABLE');
    expect(byName.gemini.status).toBe('API_REACHABLE');

    expect(byName.plaid.status).toBe('NOT_CONFIGURED');
    expect(byName.coinbase.status).toBe('NOT_CONFIGURED');
    expect(byName.wise.status).toBe('NOT_CONFIGURED');
    expect(byName.shakepay.status).toBe('API_REACHABLE');

    for (const item of health) {
      expect(item.status).not.toBe('connected');
      expect(item.authentication).toBeDefined();
      expect(item.details).not.toMatch(/secret|token|private.?key/i);
    }
  });

  it('reports an unreachable public endpoint without claiming authentication', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network unavailable');
    }));

    const health = await checkAllNonStripeGateways();
    const binance = health.find(item => item.gateway === 'binance');
    expect(binance?.status).toBe('UNAVAILABLE');
    expect(binance?.authentication).toBe('PUBLIC_ENDPOINT_ONLY');
  });
});
