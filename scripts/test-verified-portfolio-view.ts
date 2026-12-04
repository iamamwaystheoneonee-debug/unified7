import assert from 'node:assert/strict';
import { buildVerifiedPortfolioView } from '../src/lib/verified-portfolio-view.js';

const now = Date.now();
const observedAt = new Date(now - 1000).toISOString();
const snapshot = {
  generatedAt: new Date(now - 1000).toISOString(),
  observations: [
    {
      id: 'chain-1', source: 'ONCHAIN_RPC', network: 'Ethereum', symbol: 'ETH',
      amount: '2', observedAt, priceUsd: 10,
      addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
    },
    {
      id: 'watch-1', source: 'ONCHAIN_RPC', network: 'Ethereum', symbol: 'USDC',
      amount: '500', observedAt, priceUsd: 1,
      addressEvidence: 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'
    },
    {
      id: 'ledger-1', source: 'INTERNAL_LEDGER', network: 'Internal ledger', symbol: 'USD',
      amount: '1000000', observedAt, priceUsd: 1,
      addressEvidence: 'NOT_APPLICABLE'
    },
    {
      id: 'wise-1', source: 'PROVIDER_API', network: 'Wise profile', symbol: 'USD',
      amount: '100', observedAt,
      evidence: 'WISE_LIVE_BALANCE_API',
      addressEvidence: 'AUTHENTICATED_PROVIDER_CONNECTION'
    },
    {
      id: 'wise-cad-1', source: 'PROVIDER_API', network: 'Wise profile', symbol: 'CAD',
      amount: '136.50', observedAt,
      evidence: 'WISE_LIVE_BALANCE_API',
      addressEvidence: 'AUTHENTICATED_PROVIDER_CONNECTION'
    },
    {
      id: 'fake-provider', source: 'PROVIDER_API', network: 'Wise profile', symbol: 'USD',
      amount: '900000', observedAt, priceUsd: 1,
      evidence: 'IMPORTED_FILE',
      addressEvidence: 'NOT_APPLICABLE'
    }
  ],
  valuation: { status: 'LIVE', complete: true, total: 20 }
};

const live = buildVerifiedPortfolioView(snapshot, now);
assert.equal(live.status, 'LIVE');
assert.equal(live.onChainTotalUsd, 20);
assert.equal(live.providerTotalUsd, 100);
assert.equal(live.providerBalances.length, 2, 'Fresh USD and CAD provider balances remain visible in original currencies.');
assert.equal(live.totalUsd, 120);
assert.equal(live.eligibleOnChainObservations.length, 1);
assert.equal(live.onChainObservations.length, 2);

const stale = buildVerifiedPortfolioView({
  ...snapshot,
  generatedAt: new Date(now - 10 * 60 * 1000).toISOString()
}, now);
assert.equal(stale.status, 'STALE');
assert.equal(stale.totalUsd, null);

const partial = buildVerifiedPortfolioView({
  ...snapshot,
  valuation: { status: 'PARTIAL', complete: false, total: null }
}, now);
assert.equal(partial.status, 'PARTIAL');
assert.equal(partial.totalUsd, null);

const unpriced = buildVerifiedPortfolioView({
  ...snapshot,
  observations: snapshot.observations.map((item: any) =>
    item.id === 'chain-1' ? { ...item, priceUsd: null } : item
  )
}, now);
assert.equal(unpriced.totalUsd, null);

const zeroPriced = buildVerifiedPortfolioView({
  ...snapshot,
  observations: snapshot.observations.map((item: any) =>
    item.id === 'chain-1' ? { ...item, priceUsd: 0 } : item
  )
}, now);
assert.equal(zeroPriced.totalUsd, null, 'Zero market prices must not make an on-chain valuation complete.');

console.log('PASS: portfolio totals exclude unverified addresses, internal ledger rows, stale data, and unpriced assets.');
