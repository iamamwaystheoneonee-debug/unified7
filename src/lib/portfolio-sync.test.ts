import { describe, expect, it } from 'vitest';
import { computeUnifiedPortfolioState, DEFAULT_ORACLE_PRICES } from './portfolio-sync';

const noActiveAddresses = {
  connectedWallet: null,
  selectedVault: null,
  monitoredAddresses: []
};

describe('portfolio data defaults', () => {
  it('starts empty without inventing holdings or portfolio value', () => {
    const state = computeUnifiedPortfolioState({}, noActiveAddresses, {});

    expect(state.balances).toEqual({});
    expect(state.totalNetWorthFiat).toBe(0);
  });

  it('does not assign a quote to a holding until a provider price is supplied', () => {
    const state = computeUnifiedPortfolioState(
      { BTC: { amount: 2 } },
      noActiveAddresses,
      {}
    );

    expect(DEFAULT_ORACLE_PRICES.BTC.priceUsd).toBe(0);
    expect(state.balances.BTC.priceUsd).toBe(0);
    expect(state.balances.BTC.fiatValue).toBe(0);
    expect(state.totalNetWorthFiat).toBe(0);
  });

  it('uses a supplied provider quote to value observed holdings', () => {
    const state = computeUnifiedPortfolioState(
      { BTC: { amount: 2 } },
      noActiveAddresses,
      { BTC: 25000 }
    );

    expect(state.balances.BTC.priceUsd).toBe(25000);
    expect(state.balances.BTC.fiatValue).toBe(50000);
    expect(state.totalNetWorthFiat).toBe(50000);
  });
});
