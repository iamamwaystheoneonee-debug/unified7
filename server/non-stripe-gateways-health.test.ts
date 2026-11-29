import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchShakepayStatus } from './shakepay-integration.js';
import { checkAllNonStripeGateways } from './non-stripe-gateways-health.js';

vi.mock('./shakepay-integration.js', () => ({
  fetchShakepayStatus: vi.fn(),
}));

describe('Non-Stripe gateway health evidence', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('does not claim account connectivity without an authenticated provider check', async () => {
    vi.mocked(fetchShakepayStatus).mockResolvedValue({ status: { indicator: 'none' } } as any);
    const results = await checkAllNonStripeGateways();
    const unverified = results.filter(item => item.evidence === 'NOT_CHECKED');
    expect(results).toHaveLength(12);
    expect(unverified).toHaveLength(11);
    expect(unverified.every(item => item.status === 'unknown' && item.authenticated === false)).toBe(true);
    expect(results.find(item => item.gateway === 'wise')?.status).toBe('unknown');
  });

  it('labels Shakepay status-feed evidence separately from account authentication', async () => {
    vi.mocked(fetchShakepayStatus).mockResolvedValue({ status: { indicator: 'none' } } as any);
    const results = await checkAllNonStripeGateways();
    const shakepay = results.find(item => item.gateway === 'shakepay');
    expect(shakepay?.status).toBe('operational');
    expect(shakepay?.evidence).toBe('PUBLIC_STATUS_FEED');
    expect(shakepay?.authenticated).toBe(false);
  });

  it('reports an unavailable status feed as degraded', async () => {
    vi.mocked(fetchShakepayStatus).mockRejectedValue(new Error('offline'));
    const results = await checkAllNonStripeGateways();
    expect(results.find(item => item.gateway === 'shakepay')?.status).toBe('degraded');
  });
});
