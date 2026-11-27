import assert from 'node:assert/strict';
import { buildEvmWatchTargets, buildEvmWatchTargetsFromUserWallets, loadTokenConfig, mergeEvmWatchTargets, parseBlockscoutTokenBalances } from '../src/lib/multi-chain-watch-sync';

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
    '10': ['addr-evm-marshall', 'addr-op-reserve', 'addr-evm-permanent'],
    '42161': ['addr-evm-marshall', 'addr-arb-reserve', 'addr-evm-permanent'],
    '8453': ['addr-evm-marshall', 'addr-evm-permanent', 'addr-base-vault'],
    '137': ['addr-evm-marshall', 'addr-evm-permanent'],
    '56': ['addr-evm-marshall', 'addr-evm-permanent'],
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
assert.equal(mergedTargets[1][0].addressEvidence, 'USER_WALLET_AND_IMPORTED_REGISTRY');
assert.equal(mergedTargets[1][0].addressId, 'wallet-owned-record-a', 'Merged watch targets retain the authenticated wallet record ID.');
assert.equal(mergedTargets[10][1].addressEvidence, 'AUTHENTICATED_USER_WALLET_RECORD');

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

// Blockscout is an indexed discovery fallback. Only positive ERC-20 entries
// with valid contract addresses become candidates; NFT rows and malformed rows
// are ignored. The scanner later re-reads each candidate balance through RPC.
const blockscoutTokens = parseBlockscoutTokenBalances([
  { value: '2500000', token: { address_hash: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', type: 'ERC-20' } },
  { value: '0', token: { address_hash: '0x0000000000000000000000000000000000000001', symbol: 'ZERO', type: 'ERC-20' } },
  { value: '1', token: { address_hash: '0x0000000000000000000000000000000000000002', symbol: 'NFT', type: 'ERC-721' } },
  { value: 'not-a-number', token: { address_hash: '0x0000000000000000000000000000000000000003', symbol: 'BAD', type: 'ERC-20' } },
  { value: '9', token: { address_hash: 'not-an-address', symbol: 'BAD', type: 'ERC-20' } },
], 8453);
assert.deepEqual(blockscoutTokens, [{
  chainId: 8453,
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  symbol: 'USDC',
}], 'Blockscout discovery must return only valid, positive ERC-20 contract candidates.');
assert.deepEqual(parseBlockscoutTokenBalances({ items: [] }, 1), [],
  'Malformed indexer payloads must not create token candidates.');

console.log('PASS: EVM watchlist maps U6 chain records and isolates authenticated user wallet records without asserting ownership.');
