import assert from 'node:assert/strict';
import { indexedTokenPages, buildEvmWatchTargets, buildEvmWatchTargetsFromUserWallets, loadTokenConfig, mergeEvmWatchTargets } from '../src/lib/multi-chain-watch-sync';

const priorTokenConfig = process.env.EVM_WATCH_TOKENS_JSON;
delete process.env.EVM_WATCH_TOKENS_JSON;
const tokens = loadTokenConfig();
if (priorTokenConfig !== undefined) process.env.EVM_WATCH_TOKENS_JSON = priorTokenConfig;
assert.deepEqual(tokens, [
  { chainId: 1, address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC' },
  { chainId: 43114, address: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', symbol: 'USDC' },
  { chainId: 43114, address: '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7', symbol: 'USDT' },
  { chainId: 43114, address: '0xA7D7079b0FEaD91F3e65f86E8915Cb59c1a4C664', symbol: 'USDC.E' },
], 'Ethereum USDC and Avalanche native USDC, native USDT, and bridged USDC.e are reconciled as distinct assets.');
assert.equal(tokens.filter((token) => token.chainId === 1 && token.address.toLowerCase() === '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48').length, 1,
  'Ethereum USDC proxy must be scanned once, not duplicated as its implementation.');

const targets = buildEvmWatchTargets();
assert.deepEqual(
  Object.fromEntries(Object.entries(targets).map(([chain, rows]) => [chain, rows.map((row) => row.addressId)])),
  {
    '1': ['addr-evm-marshall'],
    '10': ['addr-op-reserve'],
    '42161': ['addr-arb-reserve'],
    '8453': [],
    '137': [],
    '43114': [],
    '56': [],
  },
  'Valid imported watch addresses must map to their configured chains and invalid checksums must be excluded',
);

for (const [chainId, rows] of Object.entries(targets)) {
  for (const row of rows) {
    assert.equal(row.addressEvidence, 'IMPORTED_REGISTRY_UNVERIFIED');
    assert.match(row.address, /^0x[0-9a-fA-F]{40}$/);
    assert.equal(row.network, ({ '1': 'Ethereum', '10': 'Optimism', '42161': 'Arbitrum One', '8453': 'Base', '137': 'Polygon', '43114': 'Avalanche C-Chain', '56': 'BNB Smart Chain' } as Record<string, string>)[chainId]);
  }
}
const userTargets = buildEvmWatchTargetsFromUserWallets([
  { id: 'wallet-owned-record-a', public_address_ethereum: targets[1][0].address },
  { id: 'wallet-owned-record-b', public_address_ethereum: '0x0000000000000000000000000000000000000001' },
  { id: 'wallet-invalid', public_address_ethereum: 'not-an-address' },
  { id: 'wallet-no-address', public_address_ethereum: '' },
  { id: 'watch-user-1', assetSymbol: 'WATCH_ETHEREUM_ABC123', public_address_ethereum: '0x0000000000000000000000000000000000000003' },
]);
for (const chainRows of Object.values(userTargets)) {
  assert.deepEqual(chainRows.map((row) => row.addressId), ['wallet-owned-record-a', 'wallet-owned-record-b', 'watch-user-1']);
}
assert.equal(userTargets[10][0].addressEvidence, 'AUTHENTICATED_USER_WALLET_RECORD');
assert.equal(userTargets[10][2].addressEvidence, 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED');
assert.equal(userTargets[10][2].label, 'User-submitted public watch address');

const mergedTargets = mergeEvmWatchTargets(targets, userTargets);
assert.equal(mergedTargets[1].length, 3, 'Same address in imported and user registries is deduplicated; watch address adds a third entry.');
assert.equal(mergedTargets[1][0].addressEvidence, 'USER_WALLET_AND_IMPORTED_REGISTRY');
assert.equal(mergedTargets[1][0].addressId, 'wallet-owned-record-a', 'Merged watch targets retain the authenticated wallet record ID.');
assert.equal(mergedTargets[10][1].addressEvidence, 'AUTHENTICATED_USER_WALLET_RECORD');
const submittedWatch = userTargets[10][2];
assert.equal(
  mergedTargets[10].find(row => row.addressId === submittedWatch.addressId)?.addressEvidence,
  'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED',
  'Imported duplicates must not upgrade a user-submitted watch address to ownership evidence.'
);
const duplicateWatchTargets = { ...userTargets, 10: [{ ...submittedWatch, address: targets[10][0].address }] };
const mergedDuplicateTargets = mergeEvmWatchTargets(targets, duplicateWatchTargets);
assert.equal(mergedDuplicateTargets[10].length, 1, 'Imported and submitted records for the same address are deduplicated.');
assert.equal(mergedDuplicateTargets[10][0].addressEvidence, 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED');

const commonAddress = targets[1][0].address;
const originalsAndWatches = [
  { id: 'owner-original', assetSymbol: 'ETH', publicAddressEthereum: commonAddress },
  { id: 'watch-duplicate', assetSymbol: 'WATCH_ETHEREUM_DUPLICATE', publicAddressEthereum: commonAddress },
  { id: 'legacy-monitoring', assetSymbol: 'WATCH_ETHEREUM_LEGACY', publicAddressEthereum: commonAddress }
];
for (const ordered of [originalsAndWatches, [...originalsAndWatches].reverse()]) {
  const selected = buildEvmWatchTargetsFromUserWallets(ordered);
  assert.equal(selected[1].length, 1);
  assert.equal(selected[1][0].addressId, 'owner-original', 'An authenticated original must win over duplicate watch rows regardless of storage ordering.');
  assert.equal(selected[1][0].addressEvidence, 'AUTHENTICATED_USER_WALLET_RECORD');
}
const originalTarget = buildEvmWatchTargetsFromUserWallets([originalsAndWatches[0]])[1][0];
const onlyWatch = buildEvmWatchTargetsFromUserWallets([originalsAndWatches[1], originalsAndWatches[2]])[1][0];
for (const order of [[originalTarget, onlyWatch], [onlyWatch, originalTarget]]) {
  const selected = mergeEvmWatchTargets(targets, { ...userTargets, 1: order })[1];
  assert.equal(selected.length, 1);
  assert.equal(selected[0].addressId, 'owner-original');
  assert.equal(selected[0].addressEvidence, 'USER_WALLET_AND_IMPORTED_REGISTRY');
}
assert.equal(mergeEvmWatchTargets(targets, { ...userTargets, 1: [onlyWatch] })[1][0].addressEvidence,
  'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED', 'A duplicate imported candidate must never grant authority to a watch-only record.');

const camelCaseTargets = buildEvmWatchTargetsFromUserWallets([
  { id: 'legacy-db-wallet', publicAddressEthereum: '0x0000000000000000000000000000000000000002' },
]);
assert.equal(camelCaseTargets[1][0].addressId, 'legacy-db-wallet',
  'The existing ledger DB wallet model uses camelCase publicAddressEthereum');

assert.deepEqual(
  Object.fromEntries(Object.entries(buildEvmWatchTargetsFromUserWallets([])).map(([chain, rows]) => [chain, rows.length])),
  { '1': 0, '10': 0, '56': 0, '137': 0, '43114': 0, '8453': 0, '42161': 0 },
  'No authenticated user wallet records must never fall back to global imported addresses',
);
console.log('PASS: EVM watchlist maps U6 chain records and isolates authenticated user wallet records without asserting ownership.');

const pages = await indexedTokenPages(async key => key === undefined
  ? { tokenBalances: ['first'], pageKey: 'more' }
  : { tokenBalances: [key] });
assert.deepEqual(pages, { rows: ['first', 'more'], complete: true });
const repeated = await indexedTokenPages(async () => ({ tokenBalances: [], pageKey: 'loop' }));
assert.equal(repeated.complete, false);
const interrupted = await indexedTokenPages(async key => {
  if (key) throw Error('offline');
  return { tokenBalances: ['saved'], pageKey: 'next' };
});
assert.deepEqual(interrupted, { rows: ['saved'], complete: false });
assert.equal((await indexedTokenPages(async () => ({}))).complete, false);
