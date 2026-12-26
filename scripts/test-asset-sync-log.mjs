import test from 'node:test';
import assert from 'node:assert/strict';
import { evmChainLog } from '../src/lib/asset-sync-log.ts';

test('operational log preserves block, coverage and status without account or error data', () => {
  const result = { chainId: 1, chainName: 'Ethereum', status: 'PARTIAL', observations: [
    { blockNumber: 42, contractAddress: null, address: 'PRIVATE_WALLET', formattedAmount: 'PRIVATE_AMOUNT' },
    { blockNumber: 42, contractAddress: 'PRIVATE_TOKEN', addressId: 'PRIVATE_ID' }
  ], errors: [
    { code: 'INDEXED_TOKEN_DISCOVERY_UNAVAILABLE', message: 'PRIVATE_URL' },
    { code: 'PRIVATE_SECRET', message: 'PRIVATE_RESPONSE' }
  ] };
  const safe = evmChainLog(result);
  assert.deepEqual(safe, { chainId: 1, network: 'Ethereum', status: 'PARTIAL', blockNumber: 42,
    nativeObservations: 1, tokenObservations: 1, errors: 2, errorCounts: {
      INDEXED_TOKEN_DISCOVERY_UNAVAILABLE: 1, OTHER: 1
    } });
  assert.doesNotMatch(JSON.stringify(safe), /PRIVATE/);
});

test('no successful observations is unavailable, not a zero balance', () => {
  assert.deepEqual(evmChainLog({chainId: 10, chainName:'Optimism', status:'FAILED',
    observations:[],errors:[{code:'CHAIN_SCAN_FAILED'}]}), {
    chainId:10,network:'Optimism',status:'FAILED',blockNumber:null,nativeObservations:0,tokenObservations:0,
    errors:1,errorCounts:{CHAIN_SCAN_FAILED:1}
  });
});
