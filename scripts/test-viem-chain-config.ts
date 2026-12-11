import assert from 'node:assert/strict';
import { generatePrivateKey } from 'viem/accounts';
import { createResilientPublicClient, createResilientWalletClient, getChainConfig } from '../src/lib/viem-resilient-provider';

for (const chainId of [1, 10, 137, 8453, 42161]) {
  assert.equal(getChainConfig(chainId).id, chainId);
}

for (const chainId of [56, 43114, 999999]) {
  assert.throws(() => getChainConfig(chainId), new RegExp(`UNSUPPORTED_CHAIN_ID:${chainId}`));
  assert.throws(() => createResilientPublicClient(chainId), new RegExp(`UNSUPPORTED_CHAIN_ID:${chainId}`));
  assert.throws(() => createResilientWalletClient(generatePrivateKey(), chainId), new RegExp(`UNSUPPORTED_CHAIN_ID:${chainId}`));
}

console.log('PASS: resilient Viem clients reject unsupported chain IDs instead of routing to Ethereum mainnet.');
