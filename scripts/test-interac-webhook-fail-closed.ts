import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LedgerEntryRecord } from '../src/lib/transactional-ledger.js';
import {
  processIncomingInteracAutodeposit,
  InteracWebhookVerificationNotConfiguredError
} from '../src/lib/interac-webhook-engine.js';

const untrustedPayload = {
  referenceNumber: 'test-unverified-event',
  senderName: 'Test Sender',
  senderEmail: 'sender@example.invalid',
  recipientEmail: 'recipient@example.invalid',
  amountCad: 1
};

await assert.rejects(
  processIncomingInteracAutodeposit(untrustedPayload),
  (error: unknown) => {
    assert.ok(error instanceof InteracWebhookVerificationNotConfiguredError);
    assert.equal(error.code, 'INTERAC_WEBHOOK_VERIFICATION_NOT_CONFIGURED');
    assert.equal(error.statusCode, 503);
    return true;
  }
);

console.log('PASS: unverified Interac payloads are rejected before ledger or receipt side effects.');

const tempLedgerDirectory = mkdtempSync(join(tmpdir(), 'unified7-settlement-test-'));
const tempLedgerPath = join(tempLedgerDirectory, 'ledger.sqlite');
const previousLedgerPath = process.env.LEDGER_DB_PATH;
process.env.LEDGER_DB_PATH = tempLedgerPath;

try {
  const { TransactionalLedgerEngine } = await import('../src/lib/transactional-ledger.js');
  const entry: LedgerEntryRecord = {
    id: 'synthetic-posting-1',
    tx_id: 'synthetic-delivery-1',
    idempotency_key: 'synthetic-settlement-event',
    account_id: 'synthetic-settlement-account',
    type: 'CREDIT',
    amount: 25,
    currency: 'CAD',
    status: 'SETTLED',
    created_at: '2026-01-01T00:00:00.000Z',
  };

  const original = await TransactionalLedgerEngine.recordTransaction(entry);
  assert.equal(original.success, true);
  assert.notEqual(original.duplicateSkipped, true);

  const replay = await TransactionalLedgerEngine.recordTransaction({
    ...entry,
    id: 'synthetic-posting-2',
    tx_id: 'synthetic-delivery-2',
  });
  assert.equal(replay.duplicateSkipped, true);
  assert.equal(await TransactionalLedgerEngine.getAccountBalance(entry.account_id), 25);

  const postings = await TransactionalLedgerEngine.queryEntries();
  assert.equal(postings.length, 1);
  assert.equal(postings[0].id, entry.id);
  console.log('PASS: a synthetic settlement replay creates exactly one ledger posting.');
} finally {
  if (previousLedgerPath === undefined) delete process.env.LEDGER_DB_PATH;
  else process.env.LEDGER_DB_PATH = previousLedgerPath;

  rmSync(tempLedgerPath, { force: true });
  rmdirSync(tempLedgerDirectory);
}
