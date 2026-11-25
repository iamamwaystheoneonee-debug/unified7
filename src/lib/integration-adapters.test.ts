import { describe, expect, it } from 'vitest';
import express from 'express';
import crypto from 'node:crypto';
import { createServer } from 'node:http';
import { integrationsWebhookRouter, integrationsWorkerRouter, integrationsApiRouter, getIntegrationInventory, registerWebhookHandler } from './integration-adapters.js';

describe('integration adapters and webhook ingress', () => {
  it('reports provider configuration without claiming authentication or health', () => {
    const inventory = getIntegrationInventory();
    expect(inventory.some((item) => item.id === 'wise' && item.kind === 'external')).toBe(true);
    expect(inventory.some((item) => item.id === 'internal-ledger' && item.kind === 'internal')).toBe(true);
    expect(inventory.every((item) => item.state === 'configured' || item.state === 'unconfigured')).toBe(true);
  });

  it('rejects an unsigned webhook before touching durable storage', async () => {
    const previousAllowlist = process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS;
    process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS = 'test-provider';
    const app = express();
    app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
    app.use('/', integrationsWebhookRouter);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/test-provider`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'evt_unsigned', type: 'balance.updated' })
      });
      expect(response.status).toBe(401);
      expect((await response.json()).error).toBe('INVALID_WEBHOOK_SIGNATURE');
    } finally {
      if (previousAllowlist === undefined) delete process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS;
      else process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS = previousAllowlist;
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('rejects an invalid HMAC signature', async () => {
    const previousSecret = process.env.TEST_PROVIDER_WEBHOOK_SECRET_TEST;
    const previousEnvironment = process.env.UNIFIED7_INTEGRATION_ENV;
    const previousAllowlist = process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS;
    process.env.UNIFIED7_INTEGRATION_ENV = 'test';
    process.env.TEST_PROVIDER_WEBHOOK_SECRET_TEST = 'test-only-secret';
    process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS = 'test-provider';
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
      const response = await fetch(`http://127.0.0.1:${address.port}/test-provider`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-webhook-signature': `sha256=${signature}` },
        body
      });
      expect(response.status).toBe(401);
    } finally {
      if (previousSecret === undefined) delete process.env.TEST_PROVIDER_WEBHOOK_SECRET_TEST;
      else process.env.TEST_PROVIDER_WEBHOOK_SECRET_TEST = previousSecret;
      if (previousEnvironment === undefined) delete process.env.UNIFIED7_INTEGRATION_ENV;
      else process.env.UNIFIED7_INTEGRATION_ENV = previousEnvironment;
      if (previousAllowlist === undefined) delete process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS;
      else process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS = previousAllowlist;
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
  it('keeps Wise and Stripe on their provider-native signature paths', async () => {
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
          body: JSON.stringify({ id: 'evt_native_guard', type: 'test.event' })
        });
        expect(response.status).toBe(409);
        expect((await response.json()).error).toBe('PROVIDER_NATIVE_WEBHOOK_REQUIRED');
      }
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('parses a valid Bearer token before attempting durable worker storage', async () => {
    const previousToken = process.env.INTEGRATION_WORKER_TOKEN;
    const previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.INTEGRATION_WORKER_TOKEN = 'test-worker-token-with-at-least-32-characters';
    delete process.env.DATABASE_URL;
    const app = express();
    app.use(express.json());
    app.use('/', integrationsWorkerRouter);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/process`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer test-worker-token-with-at-least-32-characters' },
        body: JSON.stringify({ limit: 1 })
      });
      // Authentication must pass; storage is deliberately unavailable in this test.
      expect(response.status).toBe(503);
      expect((await response.json()).error).toBe('WEBHOOK_WORKER_UNAVAILABLE');
    } finally {
      if (previousToken === undefined) delete process.env.INTEGRATION_WORKER_TOKEN;
      else process.env.INTEGRATION_WORKER_TOKEN = previousToken;
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('does not accept unsigned event-id headers as the idempotency key', async () => {
    const previousSecret = process.env.TEST_PROVIDER_WEBHOOK_SECRET_TEST;
    const previousEnvironment = process.env.UNIFIED7_INTEGRATION_ENV;
    const previousAllowlist = process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS;
    process.env.UNIFIED7_INTEGRATION_ENV = 'test';
    process.env.TEST_PROVIDER_WEBHOOK_SECRET_TEST = 'test-only-secret';
    process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS = 'test-provider';
    const app = express();
    app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
    app.use('/', integrationsWebhookRouter);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    try {
      const body = JSON.stringify({ type: 'balance.updated' });
      const signature = crypto.createHmac('sha256', 'test-only-secret').update(body).digest('hex');
      const response = await fetch(`http://127.0.0.1:${address.port}/test-provider`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-webhook-signature': `sha256=${signature}`, 'x-webhook-id': 'unsigned-header-event-id' },
        body
      });
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe('WEBHOOK_EVENT_ID_REQUIRED');
    } finally {
      if (previousSecret === undefined) delete process.env.TEST_PROVIDER_WEBHOOK_SECRET_TEST;
      else process.env.TEST_PROVIDER_WEBHOOK_SECRET_TEST = previousSecret;
      if (previousEnvironment === undefined) delete process.env.UNIFIED7_INTEGRATION_ENV;
      else process.env.UNIFIED7_INTEGRATION_ENV = previousEnvironment;
      if (previousAllowlist === undefined) delete process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS;
      else process.env.INTEGRATION_GENERIC_HMAC_PROVIDERS = previousAllowlist;
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('rejects unauthorized worker calls before database access', async () => {
    const previousToken = process.env.INTEGRATION_WORKER_TOKEN;
    const previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.INTEGRATION_WORKER_TOKEN = 'test-worker-token-with-at-least-32-characters';
    delete process.env.DATABASE_URL;
    const app = express();
    app.use(express.json());
    app.use('/', integrationsWorkerRouter);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/process`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer wrong-token' }, body: '{}'
      });
      expect(response.status).toBe(401);
      expect((await response.json()).error).toBe('WORKER_UNAUTHORIZED');
    } finally {
      if (previousToken === undefined) delete process.env.INTEGRATION_WORKER_TOKEN;
      else process.env.INTEGRATION_WORKER_TOKEN = previousToken;
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it('fails closed when internal events cannot be durably queued', async () => {
    registerWebhookHandler('internal-audit', async () => undefined);
    const previousDatabaseUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    const app = express();
    app.use(express.json());
    app.use('/', integrationsApiRouter);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server failed to bind.');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/internal-events`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'internal-audit', eventId: 'evt_durable_required', eventType: 'test', payload: {} })
      });
      expect(response.status).toBe(503);
      expect((await response.json()).error).toBe('INTERNAL_EVENT_STORAGE_UNAVAILABLE');
    } finally {
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

});
