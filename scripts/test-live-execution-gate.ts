import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { UnreconciledLiveOperation } from '../api/live-execution-gate';

const { rejectUnreconciledLiveExecution } = await import('../api/live-execution-gate');
for (const operation of ['exchange_trade', 'exchange_swap', 'coinbase_trade', 'server_key_send', 'server_wallet_send', 'server_settle_broadcast', 'bank_withdrawal', 'bank_account_link', 'bank_deposit', 'card_pos'] as UnreconciledLiveOperation[]) {
  let nextCalled = false;
  const response: { status?: number; body?: any } = {};
  const gate = rejectUnreconciledLiveExecution(operation as any);
  gate({ operation }, {
    status(code: number) { response.status = code; return this; },
    json(body: any) { response.body = body; return this; }
  }, () => { nextCalled = true; });
  assert.equal(nextCalled, false, `${operation} must not reach an unverified execution handler`);
  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
  assert.equal(response.body.operation, operation);
  assert.equal(response.body.transactionExecuted, false);
  assert.equal(typeof response.body.message, 'string');
}

const serverSource = readFileSync(fileURLToPath(new URL('../server.ts', import.meta.url)), 'utf8');
assert.match(serverSource, /app\.post\('\/api\/stripe\/payout',\s*requireAuth,\s*requireMfa,\s*rejectUnreconciledLiveExecution\('bank_withdrawal'\)\);/,
  'Stripe payouts must stop at the verified bank settlement gate until an owner-bound payout adapter exists');

for (const route of [
  /app\.post\('\/api\/plaid\/create-link-token', requireAuth, rejectUnreconciledLiveExecution\('bank_account_link'\)\);/,
  /app\.post\('\/api\/plaid\/link', requireAuth, rejectUnreconciledLiveExecution\('bank_account_link'\)\);/,
  /app\.post\('\/api\/plaid\/stripe-connect', requireAuth, rejectUnreconciledLiveExecution\('bank_account_link'\)\);/,
  /app\.post\('\/api\/stripe\/plaid-ach-payment', requireAuth, rejectUnreconciledLiveExecution\('bank_deposit'\)\);/,
  /app\.post\('\/api\/plaid\/exchange-public-token', requireAuth, rejectUnreconciledLiveExecution\('bank_account_link'\)\);/
]) assert.match(serverSource, route, 'bank account linking and ACH execution must remain unavailable without verified provider integration');

assert.match(serverSource, /app\.post\('\/api\/exchanges\/etransfer\/autodeposit\/check', requireAuth, requireMfa, \(_req: any, res: any\) => \{\s*return res\.status\(503\)/,
  'Interac auto-deposit status must not be inferred from the email address');

console.log('PASS: unverified exchange, send, bank withdrawal, bank linking, bank deposits, Interac auto-deposit, and card routes fail closed without execution.');
