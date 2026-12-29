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

describe('portfolio integrity', () => {
  it('preserves exact Ethereum and Bitcoin base units', () => {
    const state = computeUnifiedPortfolioState({ ETH: { amount: '1.000000000000000001' }, BTC: { amount: '0.00000001' } }, noActiveAddresses);
    expect(state.balances.ETH.balanceRaw).toBe('1000000000000000001');
    expect(state.balances.BTC.balanceRaw).toBe('1');
  });
  it.each(['-1', '1abc', 'NaN', '0.000000001'])('rejects invalid BTC amount %s', amount => {
    expect(() => computeUnifiedPortfolioState({ BTC: { amount } }, noActiveAddresses)).toThrow();
  });
  it.each([undefined, -1, NaN, Infinity, 0])('marks invalid or absent quote %s unavailable', quote => {
    const state = computeUnifiedPortfolioState({ BTC: { amount: '1' } }, noActiveAddresses, quote === undefined ? {} : { BTC: quote });
    expect(state.balances.BTC.valuationAvailable).toBe(false);
    expect(state.valuationComplete).toBe(false);
  });
  it('distinguishes a quoted zero holding from an unavailable valuation', () => {
    const state = computeUnifiedPortfolioState({ BTC: { amount: '0' } }, noActiveAddresses, { BTC: 25000 });
    expect(state.balances.BTC.valuationAvailable).toBe(true);
    expect(state.valuationComplete).toBe(true);
    expect(state.totalNetWorthFiat).toBe(0);
  });
});
