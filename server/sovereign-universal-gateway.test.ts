import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetSecret = vi.hoisted(() => vi.fn());

vi.mock('../src/lib/secrets-manager.js', () => ({
  secretsManager: {
    getSecret: mockGetSecret
  }
}));

import { universalGatewayRouter } from '../api/sovereignUniversalGatewayApi.js';

const stripeApiKey = 'sk_test_universal_gateway_only';
const webhookSecret = 'whsec_universal_gateway_test_secret';
const payload = JSON.stringify({
  id: 'evt_test_universal_gateway',
  object: 'event',
  api_version: '2025-01-27.acacia',
  created: Math.floor(Date.now() / 1000),
  data: { object: { id: 'acct_test' } },
  livemode: false,
  pending_webhooks: 1,
  type: 'account.updated'
});

function createSignature(body: string, secret = webhookSecret): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', secret)
    .update(`${timestamp}.${body}`, 'utf8')
    .digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

describe('Sovereign universal gateway API', () => {
  const app = express();
  let baseUrl: string;
  let server: ReturnType<typeof app.listen>;

  beforeAll(async () => {
    app.use(universalGatewayRouter);
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  });

  beforeEach(() => {
    mockGetSecret.mockReset();
    mockGetSecret.mockImplementation(async (secretId: string) => {
      if (secretId === 'STRIPE_SECRET_KEY') return stripeApiKey;
      if (secretId === 'STRIPE_WEBHOOK_SECRET') return webhookSecret;
      return '';
    });
  });

  it('does not report unverified provider status as operational', async () => {
    const response = await fetch(`${baseUrl}/gateway-status`);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      status: 'UNKNOWN',
      error: 'LIVE_PROVIDER_STATUS_UNVERIFIED'
    });
  });

  it('verifies Stripe signatures against the configured webhook secret', async () => {
    const response = await fetch(`${baseUrl}/stripe-webhook-verify`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': createSignature(payload)
      },
      body: payload
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      signatureVerified: true,
      eventId: 'evt_test_universal_gateway',
      eventType: 'account.updated'
    });
  });

  it('does not report a payout as processed after signature verification alone', async () => {
    const response = await fetch(`${baseUrl}/stripe-payout-webhook`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': createSignature(payload)
      },
      body: payload
    });

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      error: 'STRIPE_PAYOUT_RECONCILIATION_UNAVAILABLE'
    });
  });

  it('fails closed when the webhook secret is unavailable', async () => {
    mockGetSecret.mockResolvedValue('');

    const response = await fetch(`${baseUrl}/stripe-webhook-verify`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': createSignature(payload)
      },
      body: payload
    });

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      success: false,
      error: 'STRIPE_CONFIGURATION_MISSING'
    });
  });
});
