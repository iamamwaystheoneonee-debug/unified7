import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';

// Invoked only by the isolated auth API security fixture, with its synthetic
// database and fresh authenticated cookie. Do not read deployment configuration.
assert.equal(process.env.NODE_ENV, 'test');
assert.ok(process.env.SOVEREIGN_DB_FILE_PATH);
assert.ok(process.env.AVERY_TERMUX_STATE_DIR);
assert.notEqual(process.env.SOVEREIGN_LEDGER_BACKEND, 'postgres');
const cookie = fs.readFileSync(0, 'utf8');
const bearer = decodeURIComponent(cookie.slice('cb_session='.length));
const authHeaders = [{ cookie }, { authorization: `Bearer ${bearer}` }];
const { averyTermuxRouter } = await import('../api/avery-termux.js');
const app = express();
app.use('/bridge', averyTermuxRouter);
const server = app.listen(0, '127.0.0.1');
try {
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const endpoint = `http://127.0.0.1:${address.port}/bridge/status?sessionId=revocation-failure-fixture`;
  for (const headers of authHeaders) {
    assert.equal((await fetch(endpoint, { headers })).status, 200);
  }
  process.env.SOVEREIGN_LEDGER_BACKEND = 'postgres';
  process.env.DATABASE_URL = 'not-a-postgres-uri'; // Rejected locally by the connection parser.
  for (const headers of authHeaders) {
    const response = await fetch(endpoint, { headers });
    assert.equal(response.status, 503, 'Unavailable persisted revocation lookup must fail closed.');
    assert.deepEqual(await response.json(), { ok: false, error: 'AUTH_CHECK_UNAVAILABLE' });
  }
  console.log('Avery owner session revocation lookup failure rejects both cookie and bearer.');
} finally {
  server.close();
}
