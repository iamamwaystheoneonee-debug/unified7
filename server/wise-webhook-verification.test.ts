import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getWiseExchangeRate,
  getWiseTotalCashUSD,
  verifyWiseProductionWebhook,
  verifyWiseWebhookSignature
} from '../src/lib/wise-live-integration.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Wise webhook signature verification', () => {
  it('does not substitute static exchange rates or balances when Wise is unavailable', async () => {
    vi.stubEnv('WISE_API_TOKEN', '');
    vi.stubEnv('WISE_ALL_ACCESS_KEY', '');
    vi.stubEnv('WISE_PERSONAL_TOKEN', '');
    vi.stubEnv('WISE_ACCESS_TOKEN', '');

    await expect(getWiseExchangeRate('CAD', 'USD'))
      .rejects.toThrow('WISE_API_TOKEN_NOT_CONFIGURED');
    await expect(getWiseTotalCashUSD())
      .rejects.toThrow('WISE_LIVE_BALANCES_UNAVAILABLE');
  });

  it('rejects a signature when RSA key parsing or verification fails', async () => {
    const verified = await verifyWiseProductionWebhook(
      Buffer.from('{"event_type":"balances#credit"}'),
      'non-empty-invalid-signature',
      'not-a-valid-public-key'
    );

    expect(verified).toBe(false);
  });

  it('does not accept an invalid signature in production through the development HMAC fallback', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('WISE_WEBHOOK_SECRET', 'test-secret');

    const verified = verifyWiseWebhookSignature(
      Buffer.from('{"event_type":"balances#credit"}'),
      'non-empty-invalid-signature'
    );

    expect(verified).toBe(false);
  });
});
