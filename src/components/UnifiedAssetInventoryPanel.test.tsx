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

it('connects each chain observation to the current wallet session without claiming signing authority', () => {
  const selected = '0x00000000000000000000000000000000000000aa';
  const other = '0x00000000000000000000000000000000000000bb';
  const snapshot = {
    success: true,
    observations: [
      { id: 'match', network: 'Ethereum', symbol: 'USDC', source: 'ONCHAIN_RPC', amount: '1', address: selected },
      { id: 'watch', network: 'Ethereum', symbol: 'WATCH', source: 'ONCHAIN_RPC', amount: '4', address: selected, addressEvidence: 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED' },
      { id: 'other', network: 'Ethereum', symbol: 'ETH', source: 'ONCHAIN_RPC', amount: '3', address: other },
      { id: 'provider', network: 'Provider', symbol: 'USD', source: 'PROVIDER_API', amount: '2', availableAmount: '0' },
    ],
  };
  const connectionRows = [{id:'trustMesh', status:'0 grants, 0 active and unexpired'}, {id:'sessionMfa', status:'verified'}];
  const html = renderToStaticMarkup(<UnifiedAssetInventoryPanel snapshot={snapshot}
    connectedWalletAddress={selected.toUpperCase().replace('0X','0x')} authorityRows={connectionRows} />);
  expect(html).toContain('0 grants, 0 active and unexpired');
  expect(html).toContain('Session MFA: verified');
  expect(html.match(/Connected wallet address matches/g)).toHaveLength(2);
  expect(html).toContain('Watch-only address record');
  expect(html).toContain('Different from connected wallet');
  expect(html).toContain('Signing and transaction authorization checked at execution');
  expect(html).toContain('Available 0');
  expect(html.match(/Available amount unverified/g)).toHaveLength(3);
});

it('does not present stale or absent connection evidence as an active grant or available funds', () => {
  const snapshot = {success:true,observations:[{id:'1',network:'Ethereum',symbol:'ETH',source:'ONCHAIN_RPC',amount:'2',address:'0x00000000000000000000000000000000000000aa'}]};
  const html = renderToStaticMarkup(<UnifiedAssetInventoryPanel snapshot={snapshot}/>);
  expect(html).toContain('Delegated grants: status unavailable');
  expect(html).toContain('No connected wallet session');
  expect(html).toContain('Available amount unverified');
  expect(html).not.toContain('Connected wallet address matches');
});

it('offers the private contract preview only in the scoped existing wallet inventory', () => {
  const scope = {scopeEmail:'owner@example.invalid',sessionCurrent:()=>true};
  const snapshot = {success:true, observations:[]};
  expect(renderToStaticMarkup(<UnifiedAssetInventoryPanel snapshot={snapshot} previewScope={scope}/>)).toContain('Find token contracts');
  expect(renderToStaticMarkup(<UnifiedAssetInventoryPanel snapshot={snapshot} compact/>)).not.toContain('Find token contracts');
  expect(renderToStaticMarkup(<UnifiedAssetInventoryPanel snapshot={snapshot} previewScope={{...scope,sessionCurrent:()=>false}}/>)).not.toContain('Find token contracts');
});
