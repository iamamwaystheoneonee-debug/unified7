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
  'All configured EVM address candidates are scanned independently on each supported EVM chain',
);
