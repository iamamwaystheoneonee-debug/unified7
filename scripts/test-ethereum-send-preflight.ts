import assert from 'node:assert/strict';
import { prepareEthereumNativeSend } from '../src/lib/ethereum-usdc-send.js';

const from = '0x0000000000000000000000000000000000000001';
const to = '0x0000000000000000000000000000000000000002';
const value = 100000000000000001n;
const fee = 42_000n;
const provider = {
  getNetwork: async () => ({ chainId: 1n } as Awaited<ReturnType<import('ethers').Provider['getNetwork']>>),
  estimateGas: async () => 21_000n,
  getFeeData: async () => new (await import('ethers')).FeeData(null, 2n, 1n),
  getBalance: async () => value + fee
};

async function main() {
  const tx = await prepareEthereumNativeSend(provider, from, to, '0.100000000000000001');
  assert.deepEqual(tx, { from, to, chainId: 1n, value, gasLimit: 21_000n, maxFeePerGas: 2n, maxPriorityFeePerGas: 1n });
  await assert.rejects(prepareEthereumNativeSend({ ...provider, getBalance: async () => value + fee - 1n }, from, to, '0.100000000000000001'), /INSUFFICIENT_ETH/);
  await assert.rejects(prepareEthereumNativeSend(provider, from, to, '1e-2'), /INVALID_AMOUNT/);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
