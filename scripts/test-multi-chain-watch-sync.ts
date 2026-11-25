import assert from 'node:assert/strict';
import { buildEvmWatchTargets } from '../src/lib/multi-chain-watch-sync';

const targets = buildEvmWatchTargets();
assert.deepEqual(
  Object.fromEntries(Object.entries(targets).map(([chain, rows]) => [chain, rows.map((row) => row.addressId)])),
  {
    '1': ['addr-evm-marshall', 'addr-evm-permanent'],
    '10': ['addr-evm-marshall'],
    '42161': ['addr-evm-marshall'],
    '8453': ['addr-base-vault'],
  },
  'Every imported EVM watch address must be assigned to the intended chain(s)',
);

for (const [chainId, rows] of Object.entries(targets)) {
  for (const row of rows) {
    assert.equal(row.addressEvidence, 'IMPORTED_REGISTRY_UNVERIFIED');
    assert.match(row.address, /^0x[0-9a-fA-F]{40}$/);
    assert.equal(row.network, ({ '1': 'Ethereum', '10': 'Optimism', '42161': 'Arbitrum One', '8453': 'Base' } as Record<string, string>)[chainId]);
  }
}
console.log('PASS: EVM watchlist assigns all five chain/address targets without asserting ownership.');
