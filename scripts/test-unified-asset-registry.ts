import assert from 'node:assert/strict';
import { buildUnifiedAssetSnapshot } from '../src/lib/unified-asset-registry.js';
import type { EvmChainScanResult } from '../src/lib/multi-chain-watch-sync.js';

const generatedAt = '2026-12-06T12:00:00.000Z';
const address = '0x0000000000000000000000000000000000000001';
const wallets = [
  { id: 'ledger-wallet', assetSymbol: 'ETH', balance: 1, publicAddressEthereum: address },
  { id: 'watch-example', assetSymbol: 'WATCH_ETHEREUM_EXAMPLE', balance: 0, publicAddressEthereum: address }
];
const observed: EvmChainScanResult['observations'][number] = {
  chainId: 1, chainName: 'Ethereum', address, addressId: 'watch-example',
  asset: 'ETH', contractAddress: null, decimals: 18, rawAmount: '1000000000000000000',
  formattedAmount: '1', providerObservedAt: generatedAt, blockNumber: 42, blockHash: '0x' + 'ab'.repeat(32),
  blockTimestamp: 1, evidence: 'RPC_READ_AT_BLOCK', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
};
const scan: EvmChainScanResult = {
  chainId: 1, chainName: 'Ethereum', status: 'SUCCESS', errors: [], observations: [observed, observed]
};

const snapshot = buildUnifiedAssetSnapshot(wallets, [scan], [], [], [
  { provider: 'Wise', profileType: 'business', currency: 'USD', amount: 100, providerAccountRef: 'fixture' }
], generatedAt);
assert.deepEqual(snapshot.sourceCounts, { INTERNAL_LEDGER: 1, ONCHAIN_RPC: 1, IMPORTED_REGISTRY: 0, PROVIDER_API: 1 });
assert.equal(snapshot.observations.length, new Set(snapshot.observations.map((item) => item.id)).size);
assert.equal(snapshot.observations.find((item) => item.source === 'ONCHAIN_RPC')?.amount, '1');
assert.equal(snapshot.valuation.total, null);
console.log('Unified asset registry source separation and deduplication passed.');
