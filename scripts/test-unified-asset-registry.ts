import assert from 'node:assert/strict';
import { buildUnifiedAssetSnapshot, isValuationEligibleObservation } from '../src/lib/unified-asset-registry';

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
assert.equal(isValuationEligibleObservation({ source: 'ONCHAIN_RPC', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', amount: '1.25' }), true);
assert.equal(isValuationEligibleObservation({ source: 'ONCHAIN_RPC', addressEvidence: 'USER_WALLET_AND_IMPORTED_REGISTRY', amount: '2.5' }), true);
assert.equal(isValuationEligibleObservation({ source: 'ONCHAIN_RPC', addressEvidence: 'IMPORTED_REGISTRY_UNVERIFIED', amount: '999' }), false);
assert.equal(isValuationEligibleObservation({ source: 'ONCHAIN_RPC', addressEvidence: 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED', amount: '999' }), false);
assert.equal(isValuationEligibleObservation({ source: 'INTERNAL_LEDGER', addressEvidence: 'NOT_APPLICABLE', amount: '1000' }), false);
assert.equal(isValuationEligibleObservation({ source: 'ONCHAIN_RPC', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', amount: 'NaN' }), false);

const watchOnlySnapshot = buildUnifiedAssetSnapshot(
  [
    { id: 'watch-evm-1', assetSymbol: 'WATCH_ETHEREUM_ABC123', balance: 0, publicAddressEthereum: '0x0000000000000000000000000000000000000003' },
    { id: 'watch-btc-1', assetSymbol: 'WATCH_BITCOIN_ABC123', balance: 0, publicAddressBitcoin: 'bc1qexample' },
    { id: 'watch-sol-1', assetSymbol: 'WATCH_SOLANA_DEF456', balance: 0, publicAddressSolana: 'Abcdefghijkmnpqrstuvwxyz123456789' },
    { id: 'authenticated-evm-duplicate', assetSymbol: 'ETH', balance: 0, publicAddressEthereum: '0x0000000000000000000000000000000000000003' },
    { id: 'authenticated-btc-duplicate', assetSymbol: 'BTC', balance: 0, publicAddressBitcoin: 'bc1qexample' },
    { id: 'authenticated-sol-duplicate', assetSymbol: 'SOL', balance: 0, publicAddressSolana: 'Abcdefghijkmnpqrstuvwxyz123456789' },
    { id: 'authenticated-sol-case-distinct', assetSymbol: 'SOL', balance: 0, publicAddressSolana: 'aBcdefghijkmnpqrstuvwxyz123456789' },
  ],
  [{
    chainId: 1, chainName: 'Ethereum', status: 'SUCCESS',
    observations: [{
      chainId: 1, chainName: 'Ethereum', addressId: 'authenticated-evm-duplicate',
      address: '0x0000000000000000000000000000000000000003',
      asset: 'ETH', contractAddress: null, decimals: 18, rawAmount: '1000000000000000000',
      formattedAmount: '1', blockNumber: 123, blockHash: '0xabc', blockTimestamp: 1,
      providerObservedAt: '2026-11-26T00:00:00.000Z', evidence: 'RPC_READ_AT_BLOCK',
      addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
    }], errors: []
  }],
  [{
    walletRecordId: 'authenticated-btc-duplicate',
    audit: {
      status: 'CHAIN_CONSISTENT', network: 'mainnet', address: 'bc1qexample',
      provider: 'mempool.space Esplora', checkedAt: '2026-11-26T00:00:00.000Z',
      tipHeight: 100, tipHash: '0xblock', confirmedUtxoCount: 1,
      unconfirmedUtxoCount: 0, confirmedBalanceSats: 100000000,
      expectedLedgerSats: null, varianceSats: null, chainStatsBalanceSats: 100000000,
      utxos: [], errors: []
    } as any
  }],
  [{
    addressId: 'authenticated-sol-duplicate', address: 'Abcdefghijkmnpqrstuvwxyz123456789',
    status: 'SUCCESS', slot: 100, errors: [],
    observations: [{
      network: 'mainnet-beta', addressId: 'authenticated-sol-duplicate',
      address: 'Abcdefghijkmnpqrstuvwxyz123456789', asset: 'SOL', mint: null,
      decimals: 9, rawAmount: '1000000000', formattedAmount: '1', slot: 100,
      observedAt: '2026-11-26T00:00:00.000Z',
      evidence: 'SOLANA_JSON_RPC_NATIVE_BALANCE',
      addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
    }]
  } as any, {
    addressId: 'authenticated-sol-case-distinct', address: 'aBcdefghijkmnpqrstuvwxyz123456789',
    status: 'SUCCESS', slot: 101, errors: [],
    observations: [{
      network: 'mainnet-beta', addressId: 'authenticated-sol-case-distinct',
      address: 'aBcdefghijkmnpqrstuvwxyz123456789', asset: 'SOL', mint: null,
      decimals: 9, rawAmount: '2000000000', formattedAmount: '2', slot: 101,
      observedAt: '2026-11-26T00:00:00.000Z',
      evidence: 'SOLANA_JSON_RPC_NATIVE_BALANCE',
      addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
    }]
  } as any],
  [],
  '2026-11-26T00:01:00.000Z'
);
const watchChainObservations = watchOnlySnapshot.observations.filter((item) => item.source === 'ONCHAIN_RPC');
assert.equal(watchChainObservations.length, 4, 'Case-distinct Solana addresses must remain separate observations.');
const unverifiedChainObservations = watchChainObservations.filter((item) =>
  item.addressEvidence === 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'
);
assert.equal(unverifiedChainObservations.length, 3,
  'EVM, Bitcoin, and Solana duplicate records must not upgrade a public watch address to authenticated valuation evidence.');
assert.ok(unverifiedChainObservations.every((item) => !isValuationEligibleObservation(item)),
  'Duplicate watch addresses must remain excluded from financial valuation.');
const caseDistinctSolana = watchChainObservations.find((item) => item.address === 'aBcdefghijkmnpqrstuvwxyz123456789');
assert.ok(caseDistinctSolana && caseDistinctSolana.addressEvidence === 'AUTHENTICATED_USER_WALLET_RECORD',
  'Case-sensitive Solana addresses must not be collapsed into a different watch address.');


console.log('PASS: unified asset registry preserves source provenance and never merges ledger balances with chain observations.');
