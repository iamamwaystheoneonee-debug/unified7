import assert from 'node:assert/strict';
import { hasCoinbaseReadOnlyPermissions, normalizeCoinbaseAccountSnapshot } from '../src/lib/coinbase-readonly.js';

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
console.log('Coinbase read-only connection tests passed.');
