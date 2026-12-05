import assert from 'node:assert/strict';
import { buildEvmWatchTargets, buildEvmWatchTargetsFromUserWallets, fetchAllAlchemyTokenBalances, loadTokenConfig, mergeEvmWatchTargets } from '../src/lib/multi-chain-watch-sync';
import { matchesWalletOwnerBinding } from '../src/lib/wallet-address-evidence';

// Owner binding: all configured identity claims must match; one-field legacy bindings remain valid.
assert.equal(matchesWalletOwnerBinding({ id: 'owner-1', email: 'owner@example.com' }, 'owner-1', 'owner@example.com'), true);
assert.equal(matchesWalletOwnerBinding({ id: 'other-user', email: 'owner@example.com' }, 'owner-1', 'owner@example.com'), false,
  'A matching email must not override a configured user-ID mismatch.');
assert.equal(matchesWalletOwnerBinding({ id: 'owner-1', email: 'other@example.com' }, 'owner-1', 'owner@example.com'), false,
  'A matching user ID must not override a configured email mismatch.');
assert.equal(matchesWalletOwnerBinding({ id: 'owner-1' }, 'owner-1', ''), true);
assert.equal(matchesWalletOwnerBinding({ email: 'owner@example.com' }, '', 'owner@example.com'), true);
assert.equal(matchesWalletOwnerBinding({ id: 'owner-1', email: 'owner@example.com' }, '', ''), false,
  'No configured owner binding must never authorize imported assets or provider balances.');

const priorTokenConfig = process.env.EVM_WATCH_TOKENS_JSON;
delete process.env.EVM_WATCH_TOKENS_JSON;
const tokens = loadTokenConfig();
if (priorTokenConfig !== undefined) process.env.EVM_WATCH_TOKENS_JSON = priorTokenConfig;
assert.deepEqual(tokens, [{
  chainId: 1,
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  symbol: 'USDC',
}], 'Canonical Ethereum USDC proxy is included by default without requiring a deployment env var.');
assert.equal(tokens.filter((token) => token.chainId === 1 && token.address.toLowerCase() === '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48').length, 1,
  'Ethereum USDC proxy must be scanned once, not duplicated as its implementation.');

const targets = buildEvmWatchTargets();
assert.deepEqual(
  Object.fromEntries(Object.entries(targets).map(([chain, rows]) => [chain, rows.map((row) => row.addressId)])),
  {
    '1': ['addr-evm-marshall', 'addr-evm-permanent'],
    '10': ['addr-op-reserve'],
    '42161': ['addr-arb-reserve'],
    '8453': ['addr-base-vault'],
    '137': [],
    '56': [],
  },
  'Every imported EVM watch address must be assigned to the intended chain(s)',
);

for (const [chainId, rows] of Object.entries(targets)) {
  for (const row of rows) {
    assert.equal(row.addressEvidence, 'IMPORTED_REGISTRY_UNVERIFIED');
    assert.match(row.address, /^0x[0-9a-fA-F]{40}$/);
    assert.equal(row.network, ({ '1': 'Ethereum', '10': 'Optimism', '42161': 'Arbitrum One', '8453': 'Base', '137': 'Polygon', '56': 'BNB Smart Chain' } as Record<string, string>)[chainId]);
  }
}
const userTargets = buildEvmWatchTargetsFromUserWallets([
  { id: 'wallet-owned-record-a', public_address_ethereum: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e' },
  { id: 'wallet-owned-record-b', public_address_ethereum: '0x71C7656EC7ab88b098defB751B7401B5f6d1476B' },
  { id: 'wallet-invalid', public_address_ethereum: 'not-an-address' },
  { id: 'wallet-no-address', public_address_ethereum: '' },
]);
for (const chainRows of Object.values(userTargets)) {
  assert.deepEqual(chainRows.map((row) => row.addressId), ['wallet-owned-record-a', 'wallet-owned-record-b']);
}
assert.equal(userTargets[10][0].addressEvidence, 'AUTHENTICATED_USER_WALLET_RECORD');

const mergedTargets = mergeEvmWatchTargets(targets, userTargets);
assert.equal(mergedTargets[1].length, 3, 'Same address in imported and user registries is deduplicated.');
assert.equal(mergedTargets[1][0].addressEvidence, 'AUTHENTICATED_USER_WALLET_AND_IMPORTED_REGISTRY');
assert.equal(mergedTargets[1][0].addressId, 'wallet-owned-record-a', 'Merged targets retain the authenticated wallet record ID.');
assert.equal(mergedTargets[10][1].addressEvidence, 'AUTHENTICATED_USER_WALLET_RECORD');

const watchOnly = buildEvmWatchTargetsFromUserWallets([{
  id: 'watch-user-1-abcdef123456',
  publicAddressEthereum: targets[1][0].address,
  blockchainLinked: false
}]);
assert.equal(watchOnly[1][0].addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS');
const mergedWatchOnly = mergeEvmWatchTargets(targets, watchOnly)[1]
  .find((row) => row.address.toLowerCase() === targets[1][0].address.toLowerCase());
assert.equal(mergedWatchOnly?.addressEvidence, 'UNVERIFIED_WATCH_AND_IMPORTED_REGISTRY');
assert.equal(mergedWatchOnly?.addressId, 'watch-user-1-abcdef123456',
  'Merged imported/watch-only targets retain the watch record ID and never gain trusted evidence.');

const conflictingDuplicate = buildEvmWatchTargetsFromUserWallets([
  { id: 'wallet-linked-record', publicAddressEthereum: targets[1][0].address, blockchainLinked: true },
  { id: 'watch-user-2-abcdef123456', publicAddressEthereum: targets[1][0].address, blockchainLinked: false }
]);
assert.equal(conflictingDuplicate[1][0].addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS',
  'A duplicate unverified watch row must not be upgraded by a second row.');

const camelCaseTargets = buildEvmWatchTargetsFromUserWallets([
  { id: 'legacy-db-wallet', publicAddressEthereum: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e' },
]);
assert.equal(camelCaseTargets[1][0].addressId, 'legacy-db-wallet',
  'The existing ledger DB wallet model uses camelCase publicAddressEthereum');

assert.deepEqual(
  Object.fromEntries(Object.entries(buildEvmWatchTargetsFromUserWallets([])).map(([chain, rows]) => [chain, rows.length])),
  { '1': 0, '10': 0, '56': 0, '137': 0, '8453': 0, '42161': 0 },
  'No authenticated user wallet records must never fall back to global imported addresses',
);
const conflictingDuplicateReverse = buildEvmWatchTargetsFromUserWallets([
  { id: 'watch-user-3-abcdef123456', publicAddressEthereum: targets[1][0].address, blockchainLinked: false },
  { id: 'wallet-linked-record-reverse', publicAddressEthereum: targets[1][0].address, blockchainLinked: true },
]);
assert.equal(conflictingDuplicateReverse[1][0].addressEvidence, 'UNVERIFIED_PUBLIC_WATCH_ADDRESS',
  'Duplicate EVM evidence must remain unverified when row order is reversed.');

const paginationRequests: Array<{ method: string; params: any[] }> = [];
const paginated = await fetchAllAlchemyTokenBalances(async (method, params) => {
  paginationRequests.push({ method, params });
  if (paginationRequests.length === 1) {
    return { tokenBalances: [{ contractAddress: '0x0000000000000000000000000000000000000001', tokenBalance: '0x1' }], pageKey: 'page-2' };
  }
  if (paginationRequests.length === 2) {
    return { tokenBalances: [{ contractAddress: '0x0000000000000000000000000000000000000002', tokenBalance: '0x2' }], pageKey: 'page-3' };
  }
  return { tokenBalances: [{ contractAddress: '0x0000000000000000000000000000000000000003', tokenBalance: '0x3' }] };
}, '0x742d35Cc6634C0532925a3b844Bc454e4438f44e');
assert.equal(paginated.complete, true);
assert.equal(paginated.pageCount, 3);
assert.equal(paginated.tokenBalances.length, 3, 'All indexed ERC-20 pages must be collected.');
assert.equal(paginationRequests[0].method, 'alchemy_getTokenBalances');
assert.equal(paginationRequests[0].params[2].maxCount, 100);
assert.equal(paginationRequests[1].params[2].pageKey, 'page-2');
assert.equal(paginationRequests[2].params[2].pageKey, 'page-3');

const partialPagination = await fetchAllAlchemyTokenBalances(async (_method, params) => {
  if (!params[2].pageKey) {
    return { tokenBalances: [{ contractAddress: '0x0000000000000000000000000000000000000004', tokenBalance: '0x4' }], pageKey: 'next' };
  }
  throw new Error('provider rate limit');
}, '0x742d35Cc6634C0532925a3b844Bc454e4438f44e');
assert.equal(partialPagination.complete, false);
assert.equal(partialPagination.errorCode, 'INDEXED_TOKEN_DISCOVERY_PARTIAL');
assert.equal(partialPagination.tokenBalances.length, 1, 'Previously received pages must be retained after a later page failure.');

console.log('PASS: EVM watchlist provenance is conservative and indexed ERC-20 discovery follows every page.');
