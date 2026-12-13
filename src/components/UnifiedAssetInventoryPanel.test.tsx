import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import UnifiedAssetInventoryPanel from './UnifiedAssetInventoryPanel';

it('shows every source without requiring prices or assuming available funds', () => {
  const snapshot = {
    success: true, refreshFailed: true,
    networks: [{ network: 'Base', status: 'PARTIAL', errors: 1, observationCount: 1 }],
    observations: [
      { id: '1', network: 'Base', symbol: 'TEST', source: 'ONCHAIN_RPC', amount: '0.000000000000000001', contractAddress: 'test-contract' },
      { id: '2', network: 'Solana', symbol: 'SOL', source: 'IMPORTED_REGISTRY', amount: '3' },
      { id: '3', network: 'Exchange', symbol: 'USD', source: 'PROVIDER_API', amount: '5', availableAmount: '0' },
      { id: '4', network: 'Exchange', symbol: 'CAD', source: 'PROVIDER_API', amount: '9' },
      { id: '5', network: 'Ledger', symbol: 'BTC', source: 'INTERNAL_LEDGER', amount: '2' },
    ],
  };
  const html = renderToStaticMarkup(<UnifiedAssetInventoryPanel snapshot={snapshot} />);
  for (const label of ['All networks (5)', 'Solana', 'test-contract', '0.000000000000000001',
    'Available 0', 'Available unknown', 'Held unknown', 'Internal ledger', 'PARTIAL', 'Refresh failed']) {
    expect(html).toContain(label);
  }
  expect(html.match(/Available amount unverified/g)).toHaveLength(3);
});
