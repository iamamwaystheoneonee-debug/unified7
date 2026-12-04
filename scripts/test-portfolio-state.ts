import assert from 'node:assert/strict';
import { DEFAULT_HOLDINGS, DEFAULT_USD_BALANCE, parseStoredUsdBalance, preserveStoredHoldings } from '../src/lib/portfolio-state';

const savedHoldings = [
  { symbol: 'BTC', amount: 0.25, avgBuyPrice: 41000 },
  { symbol: 'ETH', amount: 1.5, avgBuyPrice: 2200 },
];
const restored = preserveStoredHoldings(savedHoldings);
assert.deepEqual(restored, savedHoldings, 'Persisted holdings must retain their exact symbols and amounts.');
assert.notEqual(restored, savedHoldings, 'Restoration must not mutate the caller array.');
assert.equal(restored.find((item) => item.symbol === 'BTC')?.amount, 0.25,
  'A saved BTC amount must never be increased by a hardcoded published balance.');
assert.deepEqual(preserveStoredHoldings([]), []);
assert.deepEqual(preserveStoredHoldings(null), [], 'Missing holdings remain empty; no assets are seeded.');
assert.deepEqual(DEFAULT_HOLDINGS, [], 'The default portfolio must not contain synthetic assets.');

assert.equal(DEFAULT_USD_BALANCE, 0, 'Missing cash data must not imply a hardcoded cash balance.');
assert.equal(parseStoredUsdBalance(null), 0);
assert.equal(parseStoredUsdBalance(''), 0);
assert.equal(parseStoredUsdBalance('not-a-number'), 0);
assert.equal(parseStoredUsdBalance('-10'), 0);
assert.equal(parseStoredUsdBalance('0'), 0);
assert.equal(parseStoredUsdBalance('1791100.00'), 1791100,
  'An existing persisted cash value is preserved rather than replaced by a default.');

console.log('PASS: portfolio initialization preserves stored values and never seeds static BTC or cash balances.');
