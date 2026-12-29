import assert from 'node:assert/strict';
import { fetchKrakenReadOnlyBalances, hasKrakenReadOnlyPermissions, normalizeKrakenBalanceSnapshot } from '../src/lib/kraken-readonly.js';

assert.equal(hasKrakenReadOnlyPermissions({ error: [], result: { permissions: ['query-funds'] } }), true);
assert.equal(hasKrakenReadOnlyPermissions({ error: [], result: { permissions: ['query-funds', 'withdraw-funds'] } }), false);
assert.equal(hasKrakenReadOnlyPermissions({ error: ['EAPI:Invalid key'], result: { permissions: ['query-funds'] } }), false);
assert.deepEqual(normalizeKrakenBalanceSnapshot({ error: [], result: {
  XXBT: { balance: '0.25', credit: '0', credit_used: '0', hold_trade: '0.1' },
  ZUSD: { balance: '100.50', credit: '0', credit_used: '0', hold_trade: '0' }
} }), [
  { currency: 'BTC', amount: '0.25', available: '0.15', hold: '0.1', credit: '0', creditUsed: '0' },
  { currency: 'USD', amount: '100.50', available: '100.5', hold: '0', credit: '0', creditUsed: '0' }
]);
assert.equal(normalizeKrakenBalanceSnapshot({ error: [], result: {
  XETH: { balance: '3.46840030', credit: '1.26844502', credit_used: '0.10002300', hold_trade: '2.14560458' }
} })[0].available, '2.49121774');
assert.throws(() => normalizeKrakenBalanceSnapshot({ error: [], result: { XXBT: { balance: '-1', credit: '0', credit_used: '0', hold_trade: '0' } } }), /KRAKEN_BALANCE_SNAPSHOT_INVALID/);
assert.throws(() => normalizeKrakenBalanceSnapshot({ error: [], result: {
  XXBT: { balance: '1', credit: '0', credit_used: '0', hold_trade: '0' },
  XBT: { balance: '2', credit: '0', credit_used: '0', hold_trade: '0' }
} }), /KRAKEN_BALANCE_DUPLICATE_CANONICAL_ASSET/);

const calls: string[] = [];
const balances = await fetchKrakenReadOnlyBalances({
  key: 'key', secret: 'secret', observedAt: '2026-12-09T00:00:00.000Z',
  request: async (path) => {
    calls.push(path);
    return path.endsWith('GetApiKeyInfo')
      ? { ok: true, data: { error: [], result: { permissions: ['query-funds'] } } }
      : { ok: true, data: { error: [], result: { ZUSD: { balance: '22.10', credit: '0', credit_used: '0', hold_trade: '2.10' } } } };
  }
});
assert.deepEqual(calls, ['/0/private/GetApiKeyInfo', '/0/private/BalanceEx']);
assert.equal(balances[0].amount, '22.10');
assert.equal(balances[0].available, '20');
assert.equal(balances[0].hold, '2.10');
await assert.rejects(fetchKrakenReadOnlyBalances({
  key: 'key', secret: 'secret', request: async () => ({ ok: true, data: { error: [], result: { permissions: ['query-funds', 'modify-trades'] } } })
}), /KRAKEN_KEY_NOT_READ_ONLY/);
console.log('Kraken read-only provider tests passed.');
