import { describe, it, expect } from 'vitest';
import { checkAllNonStripeGateways } from './non-stripe-gateways-health.js';

describe('Non-Stripe Gateways Health & Integration Audit', () => {
  it('returns health status for all non-Stripe production integrations', async () => {
    const health = await checkAllNonStripeGateways();
    expect(health.length).toBeGreaterThanOrEqual(12);
    
    const shakepayHealth = health.find(h => h.gateway === 'shakepay');
    expect(shakepayHealth).toBeDefined();
    expect(['operational', 'degraded', 'unknown']).toContain(shakepayHealth?.status);
    expect(shakepayHealth?.evidenceClass).toBe('PUBLIC_STATUS_FEED_ONLY');
    expect(shakepayHealth?.accountConnectionVerified).toBe(false);

    const plaidHealth = health.find(h => h.gateway === 'plaid');
    expect(plaidHealth).toBeDefined();
    expect(plaidHealth?.status).toBe('unknown');
    expect(plaidHealth?.lastChecked).toBeNull();
    expect(plaidHealth?.accountConnectionVerified).toBe(false);
    expect(plaidHealth?.evidenceClass).toBe('NO_AUTHENTICATED_PROVIDER_PROBE');
  });
});
