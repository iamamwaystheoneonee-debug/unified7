import { describe, expect, it } from 'vitest';
import express from 'express';
import crypto from 'node:crypto';
import { createServer } from 'node:http';
import { integrationsWebhookRouter, getIntegrationInventory } from './integration-adapters.js';

describe('integration adapters and webhook ingress', () => {
  it('reports provider configuration without claiming authentication or health', () => {
    const inventory = getIntegrationInventory();
    expect(inventory.some((item) => item.id === 'wise' && item.kind === 'external')).toBe(true);
    expect(inventory.some((item) => item.id === 'internal-ledger' && item.kind === 'internal')).toBe(true);
    expect(inventory.every((item) => item.state === 'configured' || item.state === 'unconfigured')).toBe(true);
  });

  it('rejects generic HMAC ingress for providers requiring native signature verification', async () => {
    const app = express();
    app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
    app.use('/', integrationsWebhookRouter);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    try {
      for (const provider of ['wise', 'stripe']) {
        const response = await fetch(`http://127.0.0.1:${address.port}/${provider}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: `evt_${provider}`, type: 'test.event' })
        });
        expect(response.status).toBe(409);
        expect((await response.json()).error).toBe('PROVIDER_NATIVE_WEBHOOK_REQUIRED');
      }
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('rejects an unsigned webhook before touching durable storage', async () => {
    const app = express();
    app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
    app.use('/', integrationsWebhookRouter);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/acme-test`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'evt_unsigned', type: 'balance.updated' })
      });
      expect(response.status).toBe(401);
      expect((await response.json()).error).toBe('INVALID_WEBHOOK_SIGNATURE');
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('rejects an invalid HMAC signature', async () => {
    process.env.ACME_TEST_WEBHOOK_SECRET = 'test-only-secret';
    const app = express();
    app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
    app.use('/', integrationsWebhookRouter);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    try {
      const body = JSON.stringify({ id: 'evt_bad_signature', type: 'balance.updated' });
      const signature = crypto.createHmac('sha256', 'wrong-secret').update(body).digest('hex');
      const response = await fetch(`http://127.0.0.1:${address.port}/wise`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-webhook-signature': `sha256=${signature}` },
        body
      });
      expect(response.status).toBe(401);
    } finally {
      delete process.env.ACME_TEST_WEBHOOK_SECRET;
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
