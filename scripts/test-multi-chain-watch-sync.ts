import assert from 'node:assert/strict';
import { buildEvmWatchTargets, buildEvmWatchTargetsFromUserWallets, mergeEvmWatchTargets } from '../src/lib/multi-chain-watch-sync';

const targets = buildEvmWatchTargets();
assert.deepEqual(
  Object.fromEntries(Object.entries(targets).map(([chain, rows]) => [chain, rows.map((row) => row.addressId)])),
  Object.fromEntries(['1', '10', '42161', '8453', '137', '56'].map((chain) => [chain, [
    'addr-evm-marshall', 'addr-evm-permanent', 'addr-base-vault',
    'addr-yield-destination', 'addr-eth-cold', 'addr-base-hot',
    'addr-base-cold', 'addr-polygon-hot', 'addr-polygon-cold',
  ]])),
  'Every imported EVM watch address must be assigned to the intended chain(s)',
);

for (const [chainId, rows] of Object.entries(targets)) {
  for (const row of rows) {
    assert.equal(row.addressEvidence, 'IMPORTED_REGISTRY_UNVERIFIED');
    assert.match(row.address, /^0x[0-9a-fA-F]{40}$/);
    assert.equal(row.network, ({ '1': 'Ethereum', '10': 'Optimism', '42161': 'Arbitrum One', '8453': 'Base', '137': 'Polygon', '56': 'BNB Chain' } as Record<string, string>)[chainId]);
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
assert.equal(mergedTargets[1].length, 9, 'All nine imported candidates remain deduplicated when matching user records are merged.');
assert.equal(mergedTargets[1][0].addressEvidence, 'USER_WALLET_AND_IMPORTED_REGISTRY');
assert.equal(mergedTargets[10].some((row) => row.addressId === 'wallet-owned-record-b' && row.addressEvidence === 'USER_WALLET_AND_IMPORTED_REGISTRY'), true);

const camelCaseTargets = buildEvmWatchTargetsFromUserWallets([
  { id: 'legacy-db-wallet', publicAddressEthereum: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e' },
]);
assert.equal(camelCaseTargets[1][0].addressId, 'legacy-db-wallet',
  'The existing ledger DB wallet model uses camelCase publicAddressEthereum');

assert.deepEqual(
  Object.fromEntries(Object.entries(buildEvmWatchTargetsFromUserWallets([])).map(([chain, rows]) => [chain, rows.length])),
  { '1': 0, '10': 0, '8453': 0, '42161': 0, '137': 0, '56': 0 },
  'No authenticated user wallet records must never fall back to global imported addresses',
);
console.log('PASS: EVM watchlist maps U6 chain records and isolates authenticated user wallet records without asserting ownership.');
