import { beforeEach, describe, expect, it } from 'vitest';
import { usePortfolioStore } from './portfolio-store';
import { computeUnifiedPortfolioState } from '../lib/portfolio-sync';

const addresses = { connectedWallet: null, selectedVault: null, monitoredAddresses: [] };
const initial = usePortfolioStore.getInitialState();

describe('portfolio store integrity', () => {
  beforeEach(() => usePortfolioStore.setState(initial, true));

  it('accepts confirmed zero instead of retaining a previous positive balance', () => {
    usePortfolioStore.getState().ingestGatewayPayload({ wise: { usdBalance: '12.34' } });
    usePortfolioStore.getState().ingestGatewayPayload({ wise: { usdBalance: '0' } });
    expect(usePortfolioStore.getState().balances.WISE_USD.balanceRaw).toBe('0');
  });

  it('does not fabricate zero from malformed provider data', () => {
    usePortfolioStore.getState().ingestGatewayPayload({ wise: { usdBalance: '12.34' } });
    usePortfolioStore.getState().ingestGatewayPayload({ wise: { usdBalance: 'invalid' } });
    expect(usePortfolioStore.getState().balances.WISE_USD.balanceRaw).toBe('1234');
  });

  it('keeps pending bridge intent separate from observed holdings', () => {
    usePortfolioStore.getState().syncBalances({ BTC: { amount: '2' } }, { BTC: 25000 });
    const before = usePortfolioStore.getState().balances.BTC;
    usePortfolioStore.getState().dispatchOptimisticBridge({ txHash: 'fixture', symbol: 'BTC', amount: 1 });
    expect(usePortfolioStore.getState().balances.BTC).toEqual(before);
    expect(usePortfolioStore.getState().inFlightBridges[0].status).toBe('pending');
  });

  it('ignores stale worker balance responses', () => {
    usePortfolioStore.getState().syncBalances({ BTC: { amount: '2' } });
    usePortfolioStore.getState().ingestWorkerPayload(computeUnifiedPortfolioState({ BTC: { amount: '99' } }, addresses));
    expect(usePortfolioStore.getState().balances.BTC.balanceRaw).toBe('200000000');
  });
});
