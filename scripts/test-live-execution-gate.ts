import assert from 'node:assert/strict';

const { rejectUnreconciledLiveExecution } = await import('../api/live-execution-gate');
for (const operation of ['exchange_trade', 'exchange_swap', 'coinbase_trade', 'server_key_send', 'server_wallet_send', 'server_settle_broadcast']) {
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
}

console.log('PASS: unreconciled exchange, swap, and server-key send routes fail closed without executing.');
