import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const server = readFileSync(resolve(process.cwd(), 'server.ts'), 'utf8');
const helper = readFileSync(resolve(process.cwd(), 'src/lib/wise-live-integration.ts'), 'utf8');

function section(source: string, startMarker: string, endMarker: string): string {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `Missing source marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, `Missing end marker after: ${startMarker}`);
  return source.slice(start, end);
}

const payout = section(
  server,
  "app.post('/api/wise/payout'",
  "const buildWiseReconciliationSnapshot"
);
assert.ok(payout.includes('requireAuth, requireMfa'));
assert.ok(payout.includes('WISE_OWNER_USER_ID'));
assert.ok(payout.includes('WISE_PROFILE_OWNERSHIP_NOT_MAPPED'));
assert.ok(payout.includes('X-Idempotency-Key'));
assert.ok(payout.includes('uuidPattern.test(idempotencyKey)'));
assert.ok(payout.includes('db.beginTransaction()'));
assert.ok(payout.includes('db.commit()'));
assert.ok(payout.includes("SELECT * FROM transactions WHERE id = ? OR hash = ?"));
assert.ok(payout.includes('SELECT * FROM wallets WHERE user_id = ? AND asset_symbol = ?'));
assert.ok(payout.includes('UPDATE wallets SET balance = ? WHERE id = ?'));
assert.ok(payout.includes('status: lifecycle'));
assert.ok(payout.includes('WISE_TRANSFER_CREATED_PENDING_SETTLEMENT'));
assert.ok(payout.includes('WISE_TRANSFER_CREATED_FUNDING_PENDING'));
assert.ok(payout.includes('SUBMISSION_UNKNOWN'));
assert.ok(!payout.includes("status: 'completed'"), 'Wise transfer creation must not be recorded as settled');
assert.ok(!payout.includes('1504691893') && !payout.includes('1504627763'), 'No hardcoded Wise beneficiary IDs');

const reconcile = section(
  server,
  'const buildWiseReconciliationSnapshot',
  "app.get('/api/wise/transfer/:id'"
);
assert.ok(reconcile.includes('WISE_OWNER_USER_ID'));
assert.ok(reconcile.includes('profileIds.length === 1'));
assert.ok(reconcile.includes('ledgerChanged: false'));
assert.ok(reconcile.includes('reconciliationApplied: false'));
assert.ok(!reconcile.includes('INSERT INTO wallets'));
assert.ok(!reconcile.includes('UPDATE wallets'));
assert.ok(!reconcile.includes('INSERT INTO transactions'));

const transferStatus = section(
  server,
  "app.get('/api/wise/transfer/:id'",
  '// GET /api/wise/rate'
);
assert.ok(transferStatus.includes("WHERE user_id = ? AND type = 'WITHDRAWAL'"));
assert.ok(transferStatus.includes('WISE_TRANSFER_NOT_FOUND'));
assert.ok(transferStatus.includes('reservationReleased'));
assert.ok(transferStatus.includes("['cancelled', 'bounced_back', 'funds_refunded', 'charged_back']"));
assert.ok(transferStatus.includes('beneficiaryCreditVerified: false'));

assert.ok(helper.includes('WISE_PROFILE_INSUFFICIENT_BALANCE'));
assert.ok(helper.includes("customerTransactionId: idempotencyKey"));
assert.ok(helper.includes("'X-Idempotency-UUID': idempotencyKey"));
assert.ok(helper.includes("fundingStatus = 'FUNDING_PENDING'"));
assert.ok(helper.includes('WISE_API_TOKEN is not configured'));
assert.ok(!helper.includes('2478350.00'));
assert.ok(!helper.includes('185000.00'));
assert.ok(!helper.includes('101924057'));
assert.ok(!helper.includes('101924589'));

console.log('Wise payout route integrity tests passed: authenticated MFA, stable idempotency, pre-submission reservation, owner-scoped status, non-destructive reconciliation, and no synthetic balances.');
