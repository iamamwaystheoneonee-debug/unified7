import assert from 'node:assert/strict';
import { fetchCoinbaseReadOnlyBalances, hasCoinbaseReadOnlyPermissions, normalizeCoinbaseAccountSnapshot } from '../src/lib/coinbase-readonly.js';

assert.equal(hasCoinbaseReadOnlyPermissions({ can_view: true, can_trade: false, can_transfer: false }), true);
assert.equal(hasCoinbaseReadOnlyPermissions({ can_view: true, can_trade: true, can_transfer: false }), false);
assert.equal(hasCoinbaseReadOnlyPermissions({ can_view: true, can_trade: false, can_transfer: true }), false);
assert.equal(hasCoinbaseReadOnlyPermissions({ can_view: false, can_trade: false, can_transfer: false }), false);
assert.deepEqual(normalizeCoinbaseAccountSnapshot({ accounts: [
  { currency: 'BTC', available_balance: { value: '0.00000001', currency: 'BTC' }, hold: { value: '0.1', currency: 'BTC' } },
  { currency: 'USDC', available_balance: { value: '12.340000', currency: 'USDC' } }
] }), [
  { currency: 'BTC', available: '0.00000001', hold: '0.1' },
  { currency: 'USDC', available: '12.340000', hold: null }
]);
assert.throws(() => normalizeCoinbaseAccountSnapshot({ accounts: [{ currency: 'BTC', available_balance: { value: '-1' } }] }), /COINBASE_ACCOUNT_SNAPSHOT_INVALID/);
assert.throws(() => normalizeCoinbaseAccountSnapshot({ accounts: [{ currency: 'BTC', available_balance: { value: 'x' } }] }), /COINBASE_ACCOUNT_SNAPSHOT_INVALID/);
assert.throws(() => normalizeCoinbaseAccountSnapshot({ accounts: 'not-an-array' }), /COINBASE_ACCOUNT_SNAPSHOT_INVALID/);

const calls: string[] = [];
const liveBalances = await fetchCoinbaseReadOnlyBalances({
  keyId: 'test-key', secretRaw: 'test-secret', observedAt: '2026-12-09T00:00:00.000Z',
  request: async ({ path }) => {
    calls.push(path);
    if (path.endsWith('/key_permissions')) return { ok: true, status: 200, data: { can_view: true, can_trade: false, can_transfer: false } };
    if (path.includes('cursor=')) return { ok: true, status: 200, data: { accounts: [{ uuid: 'account-2', currency: 'USDC', available_balance: { value: '3.21' }, hold: { value: '0.79' } }], has_next: false } };
    return { ok: true, status: 200, data: { accounts: [{ uuid: 'account-1', currency: 'BTC', available_balance: { value: '0.00000001' }, hold: { value: '0.00000002' } }], has_next: true, cursor: 'next-page' } };
  }
});
assert.deepEqual(liveBalances.map(({ currency, amount, available, hold, providerAccountRef }) => ({ currency, amount, available, hold, providerAccountRef })), [
  { currency: 'BTC', amount: '0.00000003', available: '0.00000001', hold: '0.00000002', providerAccountRef: 'account-1' },
  { currency: 'USDC', amount: '4', available: '3.21', hold: '0.79', providerAccountRef: 'account-2' }
]);
assert.equal(calls.length, 3);
await assert.rejects(fetchCoinbaseReadOnlyBalances({
  keyId: 'test-key', secretRaw: 'test-secret', request: async () => ({ ok: true, status: 200, data: { can_view: true, can_trade: true, can_transfer: false } })
}), /COINBASE_KEY_NOT_READ_ONLY/);
console.log('Coinbase read-only connection tests passed.');
