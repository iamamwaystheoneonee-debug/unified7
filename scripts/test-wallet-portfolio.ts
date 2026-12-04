import assert from 'node:assert/strict';
import { computeUnifiedPortfolioState } from '../src/lib/portfolio-sync';
import { usePortfolioStore } from '../src/store/portfolio-store';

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
usePortfolioStore.getState().ingestGatewayPayload({
  wise: { usdBalance: 1250, cadBalance: 900 },
  coinbase: { ETH: { amount: 2.5 } }
});
assert.equal(usePortfolioStore.getState().rawHoldings.WISE_USD.amount, 1250);
assert.equal(usePortfolioStore.getState().rawHoldings.WISE_CAD.amount, 900);
assert.equal(usePortfolioStore.getState().rawHoldings.ETH.amount, 2.5);

usePortfolioStore.getState().ingestGatewayPayload({ stripe: { balanceUsd: 75 } });
assert.equal(usePortfolioStore.getState().rawHoldings.STRIPE_USD.amount, 75);
usePortfolioStore.getState().ingestGatewayPayload({ stripe: { balanceUsd: -10 } });
assert.equal(usePortfolioStore.getState().rawHoldings.STRIPE_USD.amount, 75,
  'Invalid negative provider values must not overwrite a prior valid Stripe balance.');
usePortfolioStore.getState().ingestGatewayPayload({ stripe: { balanceUsd: 0 } });
assert.equal(usePortfolioStore.getState().rawHoldings.STRIPE_USD.amount, 0,
  'A confirmed live Stripe zero must clear a stale cached balance.');

usePortfolioStore.getState().ingestGatewayPayload({
  wise: { usdBalance: 0, cadBalance: 0 },
  coinbase: { ETH: { amount: 0 } }
});
assert.equal(usePortfolioStore.getState().rawHoldings.WISE_USD.amount, 0,
  'A confirmed live Wise USD zero must clear a stale cached balance.');
assert.equal(usePortfolioStore.getState().rawHoldings.WISE_CAD.amount, 0,
  'A confirmed live Wise CAD zero must clear a stale cached balance.');
assert.equal(usePortfolioStore.getState().rawHoldings.ETH.amount, 0,
  'A confirmed live Coinbase zero must clear a stale cached balance.');

console.log('PASS: portfolio totals use only live prices and fresh provider zero balances replace stale cached values.');
