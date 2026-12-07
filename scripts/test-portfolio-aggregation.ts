import assert from 'node:assert/strict';
import { summarizePortfolio, type PricedObservation } from '../src/lib/unified-asset-pricing';

const base: PricedObservation = {
  id: 'first', network: 'Ethereum', chainId: 1, source: 'ONCHAIN_RPC',
  address: 'first', walletRecordId: null, symbol: 'ETH', contractAddress: null,
  decimals: 18, amount: '1.000000000000000001', observedAt: '', blockNumber: 1, blockHash: null,
  evidence: '', addressEvidence: '', spendability: 'NOT_ASSERTED',
  priceUsd: 2000, priceSource: 'CoinGecko', priceObservedAt: ''
};
const observations: PricedObservation[] = [
  base,
  { ...base, id: 'second', address: 'second', amount: '0.000000000000000002' },
  { ...base, id: 'ledger', network: 'Ledger', source: 'INTERNAL_LEDGER', chainId: null, amount: '100', priceUsd: null },
  { ...base, id: 'provider', network: 'Wise', source: 'PROVIDER_API', chainId: null, symbol: 'USD', amount: '10', priceUsd: null },
  { ...base, id: 'import', source: 'IMPORTED_REGISTRY', amount: '999' }
];
const complete = summarizePortfolio(observations, [{ errors: 0 }]);
assert.equal(complete.valuation.total, 2000);
assert.equal(complete.assets.length, 3);
assert.equal(complete.assets[0].amount, '1.000000000000000003');
assert.equal(complete.assets.find((asset) => asset.source === 'PROVIDER_API')?.observedUsd, 10);
const partial = summarizePortfolio(observations, [{ errors: 1 }]);
assert.equal(partial.valuation.total, null);
assert.equal(partial.valuation.observedSubtotal, 2000);
assert.equal(partial.valuation.status, 'PARTIAL');
console.log('Portfolio aggregation passed');
