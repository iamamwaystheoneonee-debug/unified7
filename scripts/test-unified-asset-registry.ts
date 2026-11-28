import assert from 'node:assert/strict';
import { buildOnChainValuation, buildUnifiedAssetSnapshot, isOnChainObservationValuationEligible, sanitizeCachedAssetSnapshot } from '../src/lib/unified-asset-registry';

const snapshot = buildUnifiedAssetSnapshot(
  [
    { id: 'ledger-eth', assetSymbol: 'ETH', balance: 3 },
    { id: 'ledger-usd', asset_symbol: 'USD', balance: '120.00' },
    { id: 'bad-row', assetSymbol: '', balance: 10 }
  ],
  [{
    chainId: 1, chainName: 'Ethereum', status: 'SUCCESS',
    observations: [{
      chainId: 1, chainName: 'Ethereum', addressId: 'wallet-a',
      address: '0x0000000000000000000000000000000000000001',
      asset: 'ETH', contractAddress: null, decimals: 18, rawAmount: '1000000000000000000',
      formattedAmount: '1', blockNumber: 123, blockHash: '0xabc', blockTimestamp: 1,
      providerObservedAt: '2026-11-26T00:00:00.000Z', evidence: 'RPC_READ_AT_BLOCK',
      addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
    }, {
      chainId: 1, chainName: 'Ethereum', addressId: 'u6-imported',
      address: '0x0000000000000000000000000000000000000002',
      asset: 'USDC', contractAddress: '0x0000000000000000000000000000000000000003',
      decimals: 6, rawAmount: '2500000', formattedAmount: '2.5',
      blockNumber: 123, blockHash: '0xabc', blockTimestamp: 1,
      providerObservedAt: '2026-11-26T00:00:00.000Z', evidence: 'RPC_READ_AT_BLOCK',
      addressEvidence: 'IMPORTED_REGISTRY_UNVERIFIED'
    }],
    errors: []
  }],
  [],
  [],
  [{ provider: 'Wise', profileType: 'business', currency: 'CAD', amount: 123.45, observedAt: '2026-11-26T00:00:30.000Z' }],
  '2026-11-26T00:01:00.000Z'
);

assert.equal(snapshot.sourceCounts.INTERNAL_LEDGER, 2);
assert.equal(snapshot.sourceCounts.ONCHAIN_RPC, 1);
assert.equal(snapshot.sourceCounts.IMPORTED_REGISTRY, 1);
assert.equal(snapshot.sourceCounts.PROVIDER_API, 1);
assert.equal(snapshot.observations.length, 5);
assert.equal(snapshot.valuation.status, 'UNAVAILABLE');
assert.equal(snapshot.valuation.total, null);
assert.equal(snapshot.ownership, 'NOT_ASSERTED');
assert.equal(snapshot.spendability, 'NOT_ASSERTED');
assert.notEqual(snapshot.observations[0].source, snapshot.observations[2].source);
assert.equal(snapshot.observations[3].source, 'IMPORTED_REGISTRY');
assert.equal(snapshot.observations[3].addressEvidence, 'IMPORTED_REGISTRY_UNVERIFIED');
assert.equal(snapshot.observations[4].source, 'PROVIDER_API');
assert.equal(snapshot.observations[4].symbol, 'CAD');
assert.equal(snapshot.observations[4].evidence, 'WISE_LIVE_BALANCE_API');
const bitcoinWatchSnapshot = buildUnifiedAssetSnapshot([], [], [{
  walletRecordId: 'watch-user-btc-abcdef123456',
  addressEvidence: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS',
  audit: {
    status: 'CHAIN_CONSISTENT', network: 'mainnet',
    address: '1P5ZEDWTKTFGxQjZphgWPQUpe554WKDfHQ',
    provider: 'mempool.space Esplora', checkedAt: '2026-11-26T00:00:00.000Z',
    tipHeight: 900000, tipHash: '0x' + 'a'.repeat(64),
    confirmedUtxoCount: 1, unconfirmedUtxoCount: 0,
    confirmedBalanceSats: 100, expectedLedgerSats: null, varianceSats: null,
    chainStatsBalanceSats: 100, utxos: [], errors: []
  }
}]);
const bitcoinWatchObservation = bitcoinWatchSnapshot.observations[0];
assert.equal(bitcoinWatchObservation.addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS');
assert.equal(isOnChainObservationValuationEligible(bitcoinWatchObservation), false,
  'A public watch address must not enter owner-bound valuation.');

const defaultBitcoinEvidenceSnapshot = buildUnifiedAssetSnapshot([], [], [{
  walletRecordId: 'legacy-wallet-without-evidence',
  audit: {
    status: 'CHAIN_CONSISTENT', network: 'mainnet',
    address: '1P5ZEDWTKTFGxQjZphgWPQUpe554WKDfHQ',
    provider: 'mempool.space Esplora', checkedAt: '2026-11-26T00:00:00.000Z',
    tipHeight: 900000, tipHash: 'a'.repeat(64),
    confirmedUtxoCount: 1, unconfirmedUtxoCount: 0,
    confirmedBalanceSats: 100, expectedLedgerSats: null, varianceSats: null,
    chainStatsBalanceSats: 100, utxos: [], errors: []
  }
}]);
assert.equal(defaultBitcoinEvidenceSnapshot.observations[0].addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS',
  'Missing Bitcoin address evidence must fail closed.');

const evidenceValuation = buildOnChainValuation([
  { source: 'ONCHAIN_RPC', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', amount: '2', priceUsd: 10 },
  { source: 'ONCHAIN_RPC', addressEvidence: 'AUTHENTICATED_USER_WALLET_AND_IMPORTED_REGISTRY', amount: '1', priceUsd: 10 },
  { source: 'ONCHAIN_RPC', addressEvidence: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS', amount: '5', priceUsd: 10 },
  { source: 'ONCHAIN_RPC', addressEvidence: 'UNVERIFIED_WATCH_AND_IMPORTED_REGISTRY', amount: '6', priceUsd: 10 },
  { source: 'ONCHAIN_RPC', addressEvidence: 'IMPORTED_REGISTRY_UNVERIFIED', amount: '7', priceUsd: 10 },
  { source: 'ONCHAIN_RPC', addressEvidence: 'USER_WALLET_AND_IMPORTED_REGISTRY', amount: '8', priceUsd: 10 },
  { source: 'ONCHAIN_RPC', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', amount: '100', priceUsd: 10, evidence: 'MEMPOOL_ESPLORA_CONFIRMED_UTXO_AUDIT:DISCREPANCY' },
  { source: 'INTERNAL_LEDGER', addressEvidence: 'NOT_APPLICABLE', amount: '1000', priceUsd: 10 }
]);
assert.equal(evidenceValuation.status, 'LIVE');
assert.equal(evidenceValuation.total, 30);
assert.equal(evidenceValuation.pricedAssetsCount, 2);
assert.equal(evidenceValuation.unpricedAssetsCount, 0);
assert.equal(isOnChainObservationValuationEligible({
  source: 'ONCHAIN_RPC',
  addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD',
  evidence: 'MEMPOOL_ESPLORA_CONFIRMED_UTXO_AUDIT:DISCREPANCY'
}), false, 'Bitcoin audit discrepancies must never enter on-chain valuation.');

const duplicateBitcoinAudit = {
  status: 'CHAIN_CONSISTENT' as const, network: 'mainnet' as const,
  address: '1P5ZEDWTKTFGxQjZphgWPQUpe554WKDfHQ',
  provider: 'mempool.space Esplora' as const, checkedAt: '2026-11-26T00:00:00.000Z',
  tipHeight: 900000, tipHash: '0x' + 'a'.repeat(64),
  confirmedUtxoCount: 1, unconfirmedUtxoCount: 0,
  confirmedBalanceSats: 100, expectedLedgerSats: null, varianceSats: null,
  chainStatsBalanceSats: 100, utxos: [], errors: []
};
const duplicateBitcoinSnapshot = buildUnifiedAssetSnapshot([], [], [
  { walletRecordId: 'wallet-linked-btc', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', audit: duplicateBitcoinAudit },
  { walletRecordId: 'watch-user-btc-abcdef123456', addressEvidence: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS', audit: duplicateBitcoinAudit }
]);
assert.equal(duplicateBitcoinSnapshot.observations.length, 1);
assert.equal(duplicateBitcoinSnapshot.observations[0].addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS',
  'A duplicate Bitcoin watch row must downgrade the shared address regardless of row order.');
const duplicateBitcoinReverseSnapshot = buildUnifiedAssetSnapshot([], [], [
  { walletRecordId: 'watch-user-btc-abcdef123456', addressEvidence: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS', audit: duplicateBitcoinAudit },
  { walletRecordId: 'wallet-linked-btc', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', audit: duplicateBitcoinAudit }
]);
assert.equal(duplicateBitcoinReverseSnapshot.observations[0].addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS',
  'Bitcoin evidence merging must be independent of row order.');

const duplicateSolanaObservation = {
  network: 'Solana mainnet-beta', addressId: 'wallet-linked-sol', address: '11111111111111111111111111111111',
  asset: 'SOL', mint: null, decimals: 9, rawAmount: '1000000000', formattedAmount: '1',
  slot: 500, observedAt: '2026-11-26T00:00:00.000Z',
  evidence: 'SOLANA_JSON_RPC_NATIVE_BALANCE' as const, addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD' as const
};
const duplicateSolanaSnapshot = buildUnifiedAssetSnapshot([], [], [], [
  { addressId: 'wallet-linked-sol', address: duplicateSolanaObservation.address, status: 'SUCCESS', observations: [duplicateSolanaObservation], slot: 500, errors: [] },
  { addressId: 'watch-user-sol-abcdef123456', address: duplicateSolanaObservation.address, status: 'SUCCESS', observations: [{ ...duplicateSolanaObservation, addressId: 'watch-user-sol-abcdef123456', addressEvidence: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS' }], slot: 500, errors: [] }
]);
assert.equal(duplicateSolanaSnapshot.observations.length, 1);
assert.equal(duplicateSolanaSnapshot.observations[0].addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS',
  'A duplicate Solana watch row must downgrade the shared address regardless of row order.');
const duplicateSolanaReverseSnapshot = buildUnifiedAssetSnapshot([], [], [], [
  { addressId: 'watch-user-sol-abcdef123456', address: duplicateSolanaObservation.address, status: 'SUCCESS', observations: [{ ...duplicateSolanaObservation, addressId: 'watch-user-sol-abcdef123456', addressEvidence: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS' }], slot: 500, errors: [] },
  { addressId: 'wallet-linked-sol', address: duplicateSolanaObservation.address, status: 'SUCCESS', observations: [duplicateSolanaObservation], slot: 500, errors: [] }
]);
assert.equal(duplicateSolanaReverseSnapshot.observations[0].addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS',
  'Solana evidence merging must be independent of row order.');

const discrepancySnapshot = buildUnifiedAssetSnapshot([], [], [{
  walletRecordId: 'wallet-linked-btc',
  addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD',
  audit: { ...duplicateBitcoinAudit, status: 'DISCREPANCY' as const }
}]);
assert.equal(discrepancySnapshot.observations.length, 1);
assert.match(discrepancySnapshot.observations[0].evidence, /:DISCREPANCY$/);
assert.equal(isOnChainObservationValuationEligible(discrepancySnapshot.observations[0]), false);

const safeLegacyCache = sanitizeCachedAssetSnapshot({
  addressEvidenceSchemaVersion: 1,
  observations: [
    { source: 'ONCHAIN_RPC', walletRecordId: 'watch-user-1-abc', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', amount: '5', priceUsd: 10 },
    { source: 'ONCHAIN_RPC', walletRecordId: 'legacy-user-wallet', addressEvidence: 'USER_WALLET_AND_IMPORTED_REGISTRY', amount: '3', priceUsd: 10 },
    { source: 'ONCHAIN_RPC', walletRecordId: 'linked-user-wallet', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', amount: '2', priceUsd: 10 },
    { source: 'ONCHAIN_RPC', walletRecordId: 'imported-only', addressEvidence: 'IMPORTED_REGISTRY_UNVERIFIED', amount: '4', priceUsd: 10 }
  ]
});
assert.equal(safeLegacyCache.observations[0].addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS');
assert.equal(safeLegacyCache.observations[1].addressEvidence, 'LEGACY_UNVERIFIED');
assert.equal(safeLegacyCache.valuation.total, 20,
  'Legacy ambiguous/watch-only observations must be excluded while linked-record observations remain eligible.');

console.log('PASS: unified asset registry preserves source provenance and excludes unverified watch/imported addresses from on-chain valuation.');
