import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createServer } from 'node:http';

const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'unified7-gateway-http-'));
const originalEnv = {
  NODE_ENV: process.env.NODE_ENV,
  SOVEREIGN_DB_FILE_PATH: process.env.SOVEREIGN_DB_FILE_PATH,
  BOOTSTRAP_ADMIN_EMAIL: process.env.BOOTSTRAP_ADMIN_EMAIL,
  BOOTSTRAP_ADMIN_PASSWORD: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  BOOTSTRAP_ADMIN_TOTP_SECRET: process.env.BOOTSTRAP_ADMIN_TOTP_SECRET
};

let server: ReturnType<typeof createServer> | undefined;
try {
  // Import the router only after redirecting the ledger singleton to an isolated temp file.
  process.env.NODE_ENV = 'test';
  process.env.SOVEREIGN_DB_FILE_PATH = path.join(tempRoot, 'isolated-test-ledger.json');
  delete process.env.BOOTSTRAP_ADMIN_EMAIL;
  delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
  delete process.env.BOOTSTRAP_ADMIN_TOTP_SECRET;

  const { integrationGatewayRouter } = await import('../api/integration-gateway.ts');
  const app = express();
  const { driveListing } = await import('../api/drive-listing.ts');
  const folderId = '1ABPIEmoPH_OWpSjHYu1DzjPRPlk3i8QM';
  const driveEnv: NodeJS.ProcessEnv = { UNIFIED7_EXISTING_ACCOUNT_ID: 'owner' };
  const calls: { url: string; auth: string | null }[] = [];
  const replies: Response[] = [];
  const listing = driveListing(driveEnv, async (url, options) => {
    calls.push({ url: String(url), auth: new Headers(options?.headers).get('Authorization') });
    return replies.shift() ?? new Response(null, { status: 500 });
  });
  app.all('/fixture/drive', (req, res) => {
    Object.assign(req, { user: { id: req.get('X-Fixture-User') } });
    return listing(req, res);
  });
  app.use(integrationGatewayRouter);
  server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server!.once('error', reject);
    server!.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = 'http://127.0.0.1:' + address.port;
  const drive = (id = 'owner', query = '', method = 'GET') => fetch(baseUrl + '/fixture/drive' + query, {
    method, headers: { 'X-Fixture-User': id, Authorization: 'Bearer app-session' }
  });
  assert.equal((await drive('other')).status, 403);
  assert.equal((await drive()).status, 503);
  driveEnv.UNIFIED7_DRIVE_ACCESS_TOKEN = 'provider-fixture';
  assert.equal((await drive('owner', '?folderId=other')).status, 400);
  assert.equal(calls.length, 0);
  const metadata = () => Response.json({ id: folderId, mimeType: 'application/vnd.google-apps.folder',
    trashed: false, capabilities: { canListChildren: true } });
  replies.push(metadata(), Response.json({ files: [], nextPageToken: 'page+2' }),
    Response.json({ files: [{ id: 'a', name: 'Example', mimeType: 'text/plain' }] }));
  const success = await drive();
  assert.equal(success.status, 200);
  assert.match(success.headers.get('cache-control') || '', /no-store/);
  assert.deepEqual((await success.json()).files, [{ id: 'a', name: 'Example', mimeType: 'text/plain' }]);
  assert.equal(calls.length, 3);
  assert.equal(new URL(calls[2].url).searchParams.get('pageToken'), 'page+2');
  assert.ok(calls.every(call => call.auth === 'Bearer provider-fixture' &&
    new URL(call.url).origin === 'https://www.googleapis.com'));
  for (const failure of [new Response('sensitive', { status: 401 }), Response.json({}),
    Response.json({ files: [], incompleteSearch: true })]) {
    replies.push(metadata(), failure);
    const failed = await drive('owner', '', 'POST');
    assert.equal(failed.status, 502);
    assert.doesNotMatch(await failed.text(), /sensitive|syncedAt|files|provider-fixture/);
  }
  const protectedPaths = [
    '/api/integrations/registry',
    '/api/integrations/wise/balances',
    '/api/integrations/coinbase/accounts',
    '/api/integrations/stripe/balance'
  ];

  for (const route of protectedPaths) {
    const response = await fetch(baseUrl + route, { redirect: 'manual' });
    assert.equal(response.status, 401, route + ' must reject requests without an authenticated session');
    const body = await response.json() as { success?: boolean; error?: string };
    assert.equal(body.success, false, route + ' must return a structured denial');
    assert.equal(body.error, 'UNAUTHORIZED_ACCESS', route + ' must not leak provider configuration to anonymous callers');
  }

  const dispatch = await fetch(baseUrl + '/api/integrations/wise/operations/read-balances', { method: 'POST' });
  assert.equal(dispatch.status, 401, 'Generic dispatch must also reject unauthenticated callers');
  const dispatchBody = await dispatch.json() as { executed?: boolean };
  assert.equal(dispatchBody.executed, undefined, 'Unauthenticated dispatch must not imply execution');

  console.log('PASS: live HTTP gateway rejects unauthenticated registry, Wise, Coinbase, Stripe and dispatch requests using an isolated temporary ledger.');
} finally {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
  }
  await rm(tempRoot, { recursive: true, force: true });
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
