import assert from 'node:assert/strict';
import { computeUnifiedPortfolioState } from '../src/lib/portfolio-sync';

const addresses = { connectedWallet: null, selectedVault: null, monitoredAddresses: [] as string[] };

const empty = computeUnifiedPortfolioState({}, addresses, {});
assert.equal(empty.totalNetWorthFiat, 0, 'An empty wallet must not inherit seeded balances.');
assert.equal(Object.keys(empty.balances).length, 0);

const unpriced = computeUnifiedPortfolioState({ ETH: { amount: '2.5' }, UNKNOWN: { amount: '100' } }, addresses, {});
assert.equal(unpriced.balances.ETH.priceUsd, 0, 'Missing live prices must not fall back to hardcoded oracle values.');
assert.equal(unpriced.balances.UNKNOWN.priceUsd, 0, 'Unknown assets must not receive a synthetic $1 price.');
assert.equal(unpriced.totalNetWorthFiat, 0, 'Unpriced balances must not inflate the portfolio total.');

const priced = computeUnifiedPortfolioState({ ETH: { amount: '2.5' } }, addresses, { ETH: 2000 });
assert.equal(priced.balances.ETH.priceUsd, 2000);
assert.equal(priced.totalNetWorthFiat, 5000);
console.log('PASS: wallet portfolio totals use only supplied live prices and never seeded balances or synthetic prices.');
