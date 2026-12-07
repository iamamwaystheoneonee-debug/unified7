import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import UnifiedAssetInventoryPanel from './UnifiedAssetInventoryPanel';

const syntheticSnapshot = {
  success: true,
  generatedAt: '2026-12-06T12:00:00.000Z',
  observations: [{
    id: 'synthetic-observation-1',
    source: 'ONCHAIN_RPC' as const,
    network: 'Synthetic Network',
    chainId: 999999,
    walletRecordId: 'synthetic-wallet-record',
    address: null,
    symbol: 'SYN',
    contractAddress: null,
    decimals: 2,
    amount: '3.25',
    observedAt: '2026-12-06T11:58:00.000Z',
    blockNumber: 42,
    blockHash: 'synthetic-block-hash',
    evidence: 'SYNTHETIC_TEST_FIXTURE',
    addressEvidence: 'SYNTHETIC_TEST_FIXTURE',
    spendability: 'NOT_ASSERTED',
    confirmationStatus: 'BLOCK_PINNED_FINALITY_UNVERIFIED' as const,
    confirmationDetails: 'Balance read at synthetic block; finality depth not verified'
  }],
  networks: [{ network: 'Synthetic Network', status: 'AVAILABLE', observationCount: 1, errors: 0 }],
  sourceCounts: { INTERNAL_LEDGER: 0, ONCHAIN_RPC: 1, IMPORTED_REGISTRY: 0, PROVIDER_API: 0 },
  valuation: { status: 'UNAVAILABLE', currency: 'USD', total: null },
  ownership: 'NOT_ASSERTED',
  spendability: 'NOT_ASSERTED',
  transactionHistory: [{ network: 'Bitcoin testnet', status: 'PARTIAL' as const, observationCount: 3 }],
  transactionObservations: [
    {
      id: 'synthetic-bitcoin-tx-confirmed', network: 'Bitcoin testnet', txid: 'a'.repeat(64),
      confirmationStatus: 'CONFIRMED' as const, confirmations: 3, blockTime: 1796558400,
      observedAt: '2026-12-06T11:58:00.000Z', direction: 'INCOMING' as const
    },
    {
      id: 'synthetic-bitcoin-tx-pending', network: 'Bitcoin testnet', txid: 'b'.repeat(64),
      confirmationStatus: 'UNCONFIRMED' as const, confirmations: 0, blockTime: null,
      observedAt: '2026-12-06T11:59:00.000Z', direction: 'OUTGOING' as const
    },
    {
      id: 'synthetic-bitcoin-tx-depth-unavailable', network: 'Bitcoin testnet', txid: 'c'.repeat(64),
      confirmationStatus: 'CONFIRMED' as const, confirmations: null, blockTime: 1796558300,
      observedAt: '2026-12-06T11:57:00.000Z', direction: 'UNKNOWN' as const
    }
  ]
};

describe('UnifiedAssetInventoryPanel', () => {
  it('shows observation provenance and limits without asserting financial availability', () => {
    const html = renderToStaticMarkup(<UnifiedAssetInventoryPanel snapshot={syntheticSnapshot} />);

    expect(html).toContain('Observed balance');
    expect(html).toContain('3.25 SYN');
    expect(html).toContain('On-chain RPC');
    expect(html).toContain('2026-12-06T11:58:00.000Z');
    expect(html).toContain('Block-pinned read · finality unverified');
    expect(html).toContain('finality depth not verified');
    expect(html).toContain('Synthetic Network');
    expect(html).toContain('AVAILABLE');
    expect(html).toContain('Valuation unavailable');
    expect(html).toContain('Ownership not independently asserted');
    expect(html).toContain('Spendability not established');
    expect(html).toContain('Settlement not verified');
    expect(html).toContain('Bitcoin transaction observations');
    expect(html).toContain('Bitcoin testnet · History PARTIAL · 3 observations');
    expect(html).toContain('Confirmed · 3 confirmations');
    expect(html).toContain('Confirmed · confirmation depth unavailable');
    expect(html).toContain('Unconfirmed');
    expect(html).toContain('incoming');
    expect(html).toContain('outgoing');
    expect(html).not.toContain('Consolidated balance');
    expect(html).not.toContain('Spendable balance');
  });

  it('labels priced observations as a partial valuation when coverage is incomplete', () => {
    const html = renderToStaticMarkup(
      <UnifiedAssetInventoryPanel snapshot={{
        ...syntheticSnapshot,
        valuation: { status: 'PARTIAL', currency: 'USD', total: null, observedSubtotal: 325 }
      }} />
    );
    expect(html).toContain('Partial on-chain value $325.00');
  });

});
