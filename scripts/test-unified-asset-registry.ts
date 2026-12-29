import assert from 'node:assert/strict';
import * as registry from '../src/lib/unified-asset-registry';
const { buildUnifiedAssetSnapshot, summarizeOnChainValuation, excludeUnverifiedOnChainPrices } = registry;
import { enrichAssetPrices } from '../src/lib/unified-asset-pricing';

const snapshot = buildUnifiedAssetSnapshot(
  [
    { id: 'ledger-eth', assetSymbol: 'ETH', balance: 3, publicAddressEthereum: '0x0000000000000000000000000000000000000001' },
    { id: 'ledger-usd', asset_symbol: 'USD', balance: '120.00' },
    { id: 'bad-row', assetSymbol: '', balance: 10 },
    { id: 'watch-user-1', assetSymbol: 'WATCH_ETHEREUM_ABC123', balance: 0, publicAddressEthereum: '0x0000000000000000000000000000000000000003' }
  ],
  [{
    chainId: 1, chainName: 'Ethereum', status: 'SUCCESS',
    observations: [{
      chainId: 1, chainName: 'Ethereum', addressId: 'ledger-eth',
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
  [
    { provider: 'Wise', profileType: 'business', currency: 'CAD', amount: 123.45, observedAt: '2026-11-26T00:00:30.000Z' },
    { provider: 'Coinbase', profileType: 'spot', currency: 'USDC', amount: '12.50', available: '12.00', hold: '0.50', providerAccountRef: 'coinbase-account-1', observedAt: '2026-11-26T00:00:30.000Z' }
  ],
  '2026-11-26T00:01:00.000Z'
);

assert.equal(snapshot.sourceCounts.INTERNAL_LEDGER, 2);
assert.equal(snapshot.sourceCounts.ONCHAIN_RPC, 1);
assert.equal(snapshot.sourceCounts.IMPORTED_REGISTRY, 1);
assert.equal(snapshot.sourceCounts.PROVIDER_API, 2);
assert.equal(snapshot.observations.length, 6);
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
assert.equal(snapshot.observations[5].amount, '12.50');
assert.equal(snapshot.observations[5].availableAmount, '12.00');
assert.equal(snapshot.observations[5].heldAmount, '0.50');
assert.equal(snapshot.observations[5].providerAccountRef, 'coinbase-account-1');
assert.equal(snapshot.observations[5].spendability, 'NOT_ASSERTED');

const watchOnlySnapshot = buildUnifiedAssetSnapshot(
  [
    { id: 'watch-btc-1', assetSymbol: 'WATCH_BITCOIN_ABC123', balance: 0, publicAddressBitcoin: 'bc1qexample' },
    { id: 'watch-sol-1', assetSymbol: 'WATCH_SOLANA_DEF456', balance: 0, publicAddressSolana: '11111111111111111111111111111111' },
  ],
  [],
  [{
    walletRecordId: 'watch-btc-1',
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
    addressId: 'watch-sol-1', address: '11111111111111111111111111111111',
    status: 'SUCCESS', slot: 100, errors: [],
    observations: [{
      network: 'mainnet-beta', addressId: 'watch-sol-1',
      address: '11111111111111111111111111111111', asset: 'SOL', mint: null,
      decimals: 9, rawAmount: '1000000000', formattedAmount: '1', slot: 100,
      observedAt: '2026-11-26T00:00:00.000Z',
      evidence: 'SOLANA_JSON_RPC_NATIVE_BALANCE',
      addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
    }]
  } as any],
  [],
  '2026-11-26T00:01:00.000Z'
);
assert.equal(watchOnlySnapshot.observations.length, 2);
assert.ok(watchOnlySnapshot.observations.every((item) =>
  item.source === 'ONCHAIN_RPC' && item.addressEvidence === 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'
), 'Bitcoin and Solana watch-only records must retain unverified provenance after chain scans.');

// Synthetic case-sensitive Base58 strings intentionally differ only by case.
// These fixtures exercise deduplication after format validation, not network validity.
const solUpper = 'A' + '1'.repeat(43);
const solLower = 'a' + '1'.repeat(43);
const mintUpper = 'B' + '1'.repeat(43);
const mintLower = 'b' + '1'.repeat(43);
const btcUpper = '1A' + '1'.repeat(30);
const btcLower = '1a' + '1'.repeat(30);
const segwit = 'bc1q' + 'p'.repeat(38);
const bitcoinAudit = (address: string) => ({
  status: 'CHAIN_CONSISTENT', network: 'mainnet', address, checkedAt: '2026-11-26T00:00:00.000Z',
  confirmedBalanceSats: 100, confirmedUtxoCount: 1, tipHeight: 100, tipHash: '0xblock', errors: []
} as any);
const solObservation = watchOnlySnapshot.observations.find(row => row.symbol === 'SOL')!;
const solScan = (address: string, mint: string) => ({
  addressId: 'watch-sol-1', address, status: 'SUCCESS', slot: 100, errors: [],
  observations: [{
    network: 'Solana mainnet-beta', addressId: 'watch-sol-1', address, asset: 'SPL', mint, decimals: 9,
    rawAmount: '1', formattedAmount: '0.000000001', slot: 100, observedAt: solObservation.observedAt,
    evidence: 'SOLANA_JSON_RPC_TOKEN_ACCOUNT', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD'
  }]
} as any);
const distinctSnapshot = buildUnifiedAssetSnapshot(
  [{ id: 'watch-sol-1', assetSymbol: 'WATCH_SOLANA_CASE', balance: 0 }],
  [],
  [btcUpper, btcLower, segwit, segwit.toUpperCase()].map(address => ({ walletRecordId: 'watch-btc-1', audit: bitcoinAudit(address) })),
  [solScan(solUpper, mintUpper), solScan(solLower, mintUpper), solScan(solUpper, mintLower), solScan(solUpper, mintUpper)]
);
assert.equal(distinctSnapshot.observations.length, 6,
  'Case-sensitive Bitcoin Base58 addresses, Solana accounts and Solana mints are distinct; equivalent SegWit and exact repeats dedupe.');
assert.equal(new Set(distinctSnapshot.observations.map(row => row.id)).size, 6);

// Historical duplicate account references can exist before watch registration was
// deduplicated. Prefer the independently registered original result, not a watch
// result whose record happens to be enumerated first.
const duplicateEvm = '0x' + 'a1'.repeat(20);
const duplicateBtc = segwit;
const duplicateSol = solUpper;
const duplicateRows = [
  { id: 'owner-evm-duplicate', assetSymbol: 'ETH', balance: 0, publicAddressEthereum: duplicateEvm },
  { id: 'owner-btc-duplicate', assetSymbol: 'BTC', balance: 0, publicAddressBitcoin: duplicateBtc },
  { id: 'owner-sol-duplicate', assetSymbol: 'SOL', balance: 0, publicAddressSolana: duplicateSol },
  { id: 'legacy-watch-evm', assetSymbol: 'WATCH_ETHEREUM_CASE', balance: 0, publicAddressEthereum: duplicateEvm },
  { id: 'watch-btc-duplicate', assetSymbol: 'WATCH_BITCOIN_CASE', balance: 0, publicAddressBitcoin: duplicateBtc },
  { id: 'watch-sol-duplicate', assetSymbol: 'WATCH_SOLANA_CASE', balance: 0, publicAddressSolana: duplicateSol }
];
const evmDuplicate = (id: string, amount: string, addressEvidence: any) => ({
  chainId: 1, chainName: 'Ethereum', addressId: id, address: duplicateEvm,
  asset: 'ETH', contractAddress: null, decimals: 18, rawAmount: amount,
  formattedAmount: amount, blockNumber: 123, blockHash: '0xabc', blockTimestamp: 1,
  providerObservedAt: '2026-11-26T00:00:00.000Z', evidence: 'RPC_READ_AT_BLOCK', addressEvidence
} as any);
const originalEvm = evmDuplicate('owner-evm-duplicate', '1', 'AUTHENTICATED_USER_WALLET_RECORD');
const watchEvm = evmDuplicate('legacy-watch-evm', '9', 'AUTHENTICATED_USER_WALLET_RECORD');
const originalBtc = { walletRecordId: 'owner-btc-duplicate', audit: { ...bitcoinAudit(duplicateBtc), confirmedBalanceSats: 100000000 } };
const watchBtc = { walletRecordId: 'watch-btc-duplicate', audit: { ...bitcoinAudit(duplicateBtc.toUpperCase()), confirmedBalanceSats: 900000000 } };
const solDuplicate = (id: string, amount: string) => {
  const scan = solScan(duplicateSol, mintUpper);
  return { ...scan, addressId: id, observations: scan.observations.map((item: any) => ({
    ...item, addressId: id, formattedAmount: amount, rawAmount: amount
  })) };
};
const originalSol = solDuplicate('owner-sol-duplicate', '1');
const watchSol = solDuplicate('watch-sol-duplicate', '9');
for (const reverse of [false, true]) {
  const order = <T,>(arr: T[]) => reverse ? [...arr].reverse() : arr;
  const result = buildUnifiedAssetSnapshot(order(duplicateRows), [{
    chainId: 1, chainName: 'Ethereum', status: 'SUCCESS', observations: order([watchEvm, originalEvm]), errors: []
  }], order([watchBtc, originalBtc]), order([watchSol, originalSol]));
  const chain = result.observations.filter(row => row.source === 'ONCHAIN_RPC');
  assert.equal(chain.length, 3, 'Each underlying chain identity must occur once, even when duplicate records exist.');
  assert.deepEqual(chain.map(row => row.walletRecordId), ['owner-evm-duplicate', 'owner-btc-duplicate', 'owner-sol-duplicate']);
  assert.ok(chain.every(row => row.addressEvidence === 'AUTHENTICATED_USER_WALLET_RECORD' && Number(row.amount) === 1));
  assert.equal(summarizeOnChainValuation(chain.map(row => ({ ...row, priceUsd: 10 }))).total, 30);
  assert.equal(result.ownership, 'NOT_ASSERTED');
  assert.equal(result.spendability, 'NOT_ASSERTED');
}
const watchResult = buildUnifiedAssetSnapshot(duplicateRows.filter(row => row.id.includes('watch')), [{
  chainId: 1, chainName: 'Ethereum', status: 'SUCCESS', observations: [watchEvm], errors: []
}], [watchBtc], [watchSol]);
assert.ok(watchResult.observations.every(item => item.addressEvidence === 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'));
assert.equal(summarizeOnChainValuation(watchResult.observations.map(row => ({ ...row, priceUsd: 10 }))).total, null);
const wrongAddressOriginal = { ...originalEvm, address: '0x' + 'bb'.repeat(20) };
const unboundClaim = buildUnifiedAssetSnapshot(duplicateRows, [{
  chainId: 1, chainName: 'Ethereum', status: 'SUCCESS', observations: [
    wrongAddressOriginal, { ...originalEvm, addressId: 'nonexistent-record' }
  ], errors: []
}], [], []);
assert.ok(unboundClaim.observations.filter(row => row.source === 'ONCHAIN_RPC').every(row => row.addressEvidence === 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'),
  'An unbound or mismatched original record assertion must remain monitoring-only.');
const failedOriginalScan = buildUnifiedAssetSnapshot(duplicateRows, [], [watchBtc, {
  walletRecordId: originalBtc.walletRecordId, audit: { ...originalBtc.audit, status: 'UNVERIFIED', confirmedBalanceSats: null }
}], [watchSol, { ...originalSol, status: 'FAILED', observations: [] }]);
assert.ok(failedOriginalScan.observations.filter(row => row.source === 'ONCHAIN_RPC').every(row => row.addressEvidence === 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'),
  'A successful public watch observation must not be promoted to original provenance merely because the original scan failed.');

const summarize = summarizeOnChainValuation;
const authenticatedRow = snapshot.observations.find(item => item.addressEvidence === 'AUTHENTICATED_USER_WALLET_RECORD')!;
const strong = { ...authenticatedRow, amount: '2', priceUsd: 100 };
const alsoRegistered = { ...authenticatedRow, id: 'owner-2', addressEvidence: 'USER_WALLET_AND_IMPORTED_REGISTRY', amount: '3', priceUsd: 100 };
const publicWatch = watchOnlySnapshot.observations.map(item => ({ ...item, priceUsd: 100000 }));
const legacyWatch = { ...strong, id: 'legacy', walletRecordId: 'watch-old', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD' };
const unknownEvidence = { ...strong, id: 'unknown', addressEvidence: '' };
const importedRow = { ...snapshot.observations.find(item => item.source === 'IMPORTED_REGISTRY')!, priceUsd: 100000 };
const valuation = summarize([strong, alsoRegistered, ...publicWatch, legacyWatch, unknownEvidence, importedRow]);
assert.equal(valuation.total, 500, 'Public monitoring alone cannot contribute to the authenticated-wallet subtotal, including stale cache observations flagged watch-only.');
assert.equal(valuation.status, 'LIVE');
assert.equal(valuation.pricedAssetsCount, 2);
assert.equal(summarize(publicWatch).total, null, 'Watch-only inventory has no authenticated wallet subtotal.');
assert.equal(summarize([strong, { ...publicWatch[0], priceUsd: null }]).status, 'LIVE',
  'An unpriced public watch observation must not downgrade an entirely priced authenticated-wallet subtotal.');
assert.equal(summarize([{ ...strong, priceUsd: null }]).status, 'PARTIAL',
  'A missing quote on an authenticated wallet remains partial.');

const cachedRows = [strong, alsoRegistered, ...publicWatch, legacyWatch, unknownEvidence, importedRow];
const sanitizedCached = excludeUnverifiedOnChainPrices(cachedRows);
assert.equal(sanitizedCached.length, cachedRows.length, 'Previously persisted public observations remain visible.');
assert.equal(sanitizedCached[0].priceUsd, 100);
assert.equal(sanitizedCached[2].priceUsd, null, 'Previously cached public watch quotes are cleared before serving any client.');
assert.equal(sanitizedCached[4].priceUsd, null, 'Historical mislabelled watch IDs cannot retain quotes.');
assert.equal(summarize(sanitizedCached).total, 500);
assert.equal(cachedRows[2].priceUsd, 100000, 'Projection never mutates the stored observations.');

const authSolBase = distinctSnapshot.observations.find(item => item.network === 'Solana mainnet-beta')!;
const authSolA = { ...authSolBase, walletRecordId: 'owner-sol-a', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', contractAddress: mintUpper };
const authSolB = { ...authSolBase, walletRecordId: 'owner-sol-b', addressEvidence: 'AUTHENTICATED_USER_WALLET_RECORD', contractAddress: mintLower };
const originalFetch = globalThis.fetch;
const quoteRequests: string[] = [];
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = new URL(String(input));
  quoteRequests.push(url.href);
  if (url.pathname.endsWith('/simple/price')) {
    return new Response(JSON.stringify({ ethereum: { usd: 100 }, bitcoin: { usd: 50000 }, solana: { usd: 200 } }), { status: 200 });
  }
  assert.equal(url.pathname.endsWith('/simple/token_price/solana'), true);
  assert.deepEqual(url.searchParams.get('contract_addresses')?.split(','), [mintUpper, mintLower]);
  return new Response(JSON.stringify({ [mintUpper]: { usd: 5 }, [mintLower]: { usd: 7 } }), { status: 200 });
}) as typeof fetch;
try {
  const result = await enrichAssetPrices([authenticatedRow, ...watchOnlySnapshot.observations, authSolA, authSolB]);
  assert.equal(result.observations[0].priceUsd, 100);
  assert.ok(result.observations.slice(1, 3).every(item => item.priceUsd === null));
  assert.equal(result.observations[3].priceUsd, 5);
  assert.equal(result.observations[4].priceUsd, 7);
  assert.equal(quoteRequests.length, 2);
  assert.ok(!new URL(quoteRequests[0]).searchParams.get('ids')?.includes('bitcoin'), 'Price queries do not include public watch-only native assets.');
} finally {
  globalThis.fetch = originalFetch;
}

console.log('PASS: unified asset registry preserves source provenance and never merges ledger balances with chain observations.');
