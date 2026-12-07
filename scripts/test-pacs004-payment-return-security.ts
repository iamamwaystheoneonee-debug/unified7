import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';

const repoRoot = process.cwd();
const withdrawalSource = fs.readFileSync(path.join(repoRoot, 'api/withdrawal.ts'), 'utf8');
assert.ok(
  /withdrawalRouter\.post\('\/pacs004-payment-return',\s*failClosedPaymentReturnHandler\)/.test(withdrawalSource),
  'Payment-return route must delegate directly to the fail-closed handler.'
);

const handlerSource = fs.readFileSync(path.join(repoRoot, 'api/payment-return-fail-closed.ts'), 'utf8');
assert.doesNotMatch(handlerSource, /from\s+['"].*(?:src\/db\/ledger|database|sqlite)/i);

const handlerUrl = pathToFileURL(path.join(repoRoot, 'api/payment-return-fail-closed.ts')).href;
const { failClosedPaymentReturnHandler } = await import(handlerUrl);
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'u7-pacs004-security-'));
const syntheticLedgerPath = path.join(tempDir, 'synthetic-ledger.json');
const syntheticLedger = JSON.stringify({
  transactions: [{ id: 'synthetic-original-tx', status: 'pending', amount: 12.34 }],
  auditLogs: []
});
fs.writeFileSync(syntheticLedgerPath, syntheticLedger, 'utf8');

const app = express();
app.use(express.json());
app.post('/api/withdrawal/pacs004-payment-return', failClosedPaymentReturnHandler);

const server = app.listen(0, '127.0.0.1');

try {
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const address = server.address();
  assert(address && typeof address === 'object', 'Expected an ephemeral test server address.');
  const endpoint = `http://127.0.0.1:${address.port}/api/withdrawal/pacs004-payment-return`;

  const requests = [
    { body: { originalTxId: 'synthetic-original-tx', returnAmountCad: 12.34 } },
    {
      body: { originalTxId: 'synthetic-original-tx', returnAmountCad: 12.34, lynxPcrn: 'synthetic-reference' },
      headers: { 'X-Signature-SHA256': 'synthetic-unverified-signature' }
    }
  ];

  for (const request of requests) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...request.headers },
      body: JSON.stringify(request.body)
    });
    const responseBody = await response.json() as { error?: string };
    assert.equal(response.status, 503);
    assert.equal(responseBody.error, 'PAYMENT_RETURN_VERIFICATION_NOT_CONFIGURED');
    assert.equal(fs.readFileSync(syntheticLedgerPath, 'utf8'), syntheticLedger);
  }
} finally {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  fs.rmSync(tempDir, { recursive: true, force: true });
}

console.log('PACS.004 fail-closed security regression passed.');
