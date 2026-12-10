import assert from 'node:assert/strict';
import type { UnreconciledLiveOperation } from '../api/live-execution-gate';

const { rejectUnreconciledLiveExecution } = await import('../api/live-execution-gate');
for (const operation of ['exchange_trade', 'exchange_swap', 'coinbase_trade', 'server_key_send', 'server_wallet_send', 'server_settle_broadcast', 'bank_withdrawal', 'card_pos'] as UnreconciledLiveOperation[]) {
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

console.log('PASS: unverified exchange, send, bank withdrawal, and card routes fail closed without execution.');
