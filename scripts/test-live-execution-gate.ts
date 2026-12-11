import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { UnreconciledLiveOperation } from '../api/live-execution-gate';
import { processIncomingInteracAutodeposit } from '../src/lib/interac-webhook-engine';

const { rejectUnreconciledLiveExecution } = await import('../api/live-execution-gate');
await assert.rejects(
  processIncomingInteracAutodeposit({
    referenceNumber: 'test-reference',
    senderName: 'Test Sender',
    senderEmail: 'sender@example.invalid',
    recipientEmail: 'recipient@example.invalid',
    amountCad: 1
  }),
  { message: 'INTERAC_PROVIDER_NOT_CONNECTED' }
);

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
const resilientTxSource = readFileSync(fileURLToPath(new URL('../src/lib/resilient-tx-api.ts', import.meta.url)), 'utf8');
const interacRoutesSource = readFileSync(fileURLToPath(new URL('../api/routes/interacRoutes.ts', import.meta.url)), 'utf8');
assert.match(serverSource, /app\.post\('\/api\/stripe\/payout',\s*requireAuth,\s*requireMfa,\s*rejectUnreconciledLiveExecution\('bank_withdrawal'\)\);/,
  'Stripe payouts must stop at the verified bank settlement gate until an owner-bound payout adapter exists');
assert.match(serverSource, /app\.post\('\/api\/wise\/payout',\s*requireAuth,\s*requireMfa,\s*requireKyc\(2\),\s*rejectUnreconciledLiveExecution\('bank_withdrawal'\)\);/,
  'Wise payouts must stop at the verified bank settlement gate until transaction authorization and durable settlement are wired');
assert.match(serverSource, /if \(!isValid\)\s*\{\s*return res\.status\(401\)\.json\(\{\s*error: sigHeader \? 'INVALID_SIGNATURE' : 'SIGNATURE_REQUIRED'/,
  'Wise webhooks must reject missing or invalid signatures before processing');
assert.match(serverSource, /app\.post\("\/api\/v1\/interac\/finalize",\s*requireAuth,\s*requireMfa,\s*rejectUnreconciledLiveExecution\('bank_withdrawal'\),/,
  'Interac finalization must remain blocked until provider settlement can be verified');
assert.match(serverSource, /app\.post\('\/api\/v1\/interac\/webhook',\s*rejectUnreconciledLiveExecution\('bank_deposit'\)\);/,
  'Interac webhook credits must remain blocked until provider signatures and settlement can be verified');
assert.match(serverSource, /if \(!isValid && process\.env\.NODE_ENV !== 'production'\)/,
  'Wise HMAC development fallback must not be used in production');
assert.match(resilientTxSource, /resilientTxRouter\.post\('\/api\/v1\/transactions\/execute',\s*rejectUnreconciledLiveExecution\('server_wallet_send'\)\);/,
  'Unwired resilient transaction execution must remain behind the live execution gate');
assert.match(resilientTxSource, /resilientTxRouter\.post\('\/api\/v1\/transactions\/worker\/start',\s*rejectUnreconciledLiveExecution\('server_wallet_send'\)\);/,
  'Unwired autonomous transaction worker must remain behind the live execution gate');
assert.doesNotMatch(resilientTxSource, /0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f367921/,
  'No default signing private key may be embedded in the transaction API');

for (const route of [
  /app\.post\('\/api\/plaid\/create-link-token', requireAuth, rejectUnreconciledLiveExecution\('bank_account_link'\)\);/,
  /app\.post\('\/api\/plaid\/link', requireAuth, rejectUnreconciledLiveExecution\('bank_account_link'\)\);/,
  /app\.post\('\/api\/plaid\/stripe-connect', requireAuth, rejectUnreconciledLiveExecution\('bank_account_link'\)\);/,
  /app\.post\('\/api\/stripe\/plaid-ach-payment', requireAuth, rejectUnreconciledLiveExecution\('bank_deposit'\)\);/,
  /app\.post\('\/api\/plaid\/exchange-public-token', requireAuth, rejectUnreconciledLiveExecution\('bank_account_link'\)\);/
]) assert.match(serverSource, route, 'bank account linking and ACH execution must remain unavailable without verified provider integration');

assert.match(serverSource, /app\.post\('\/api\/exchanges\/etransfer\/autodeposit\/check', requireAuth, requireMfa, \(_req: any, res: any\) => \{\s*return res\.status\(503\)/,
  'Interac auto-deposit status must not be inferred from the email address');
assert.match(interacRoutesSource, /interacRouter\.get\('\/principal',\s*\(_req,\s*res\)\s*=>\s*res\.status\(503\)/,
  'Interac principal status must not claim unverified membership or account details');
assert.match(interacRoutesSource, /interacRouter\.get\('\/history',\s*\(_req,\s*res\)\s*=>\s*res\.status\(503\)/,
  'Interac history must not report fabricated settlement records');
assert.match(interacRoutesSource, /interacRouter\.post\('\/direct-deposit',\s*rejectUnreconciledLiveExecution\('bank_deposit'\)\);/,
  'Legacy direct-deposit route must not create synthetic ledger credits');
assert.match(interacRoutesSource, /interacRouter\.post\('\/send',\s*rejectUnreconciledLiveExecution\('bank_withdrawal'\)\);/,
  'Legacy Interac send route must not report transfers without a live provider');
assert.doesNotMatch(interacRoutesSource, /globalLedger|interacTransactions|whenwerisee@gmail\.com/,
  'Interac routes must not expose hard-coded principal details or seed synthetic transactions');

console.log('PASS: unverified exchange, send, bank withdrawal, bank linking, bank deposits, Interac, and card routes fail closed without execution.');
