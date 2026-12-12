import assert from 'node:assert/strict';
import { Interface } from 'ethers';
import { simulateAvalancheTransfer } from '../src/lib/avalanche-transfer-preflight';

const tokenAbi = new Interface([
  'function balanceOf(address owner) view returns (uint256)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
]);
const sender = '0x0000000000000000000000000000000000000001';
const recipient = '0x0000000000000000000000000000000000000002';
const token = '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E';
function mockProvider(options: { chainId?: number; nativeBalance?: bigint; tokenBalance?: bigint; tokenSymbol?: string; tokenDecimals?: number; failCall?: boolean } = {}) {
  return {
    getNetwork: async () => ({ chainId: BigInt(options.chainId ?? 43114) }),
    getBlock: async () => ({ number: 500, hash: '0x' + 'a'.repeat(64) }),
    call: async (tx: any) => {
      if (options.failCall && tx.to?.toLowerCase() !== token.toLowerCase()) throw new Error('simulation revert');
      if (tx.data?.slice(0, 10) === '0x70a08231') return tokenAbi.encodeFunctionResult('balanceOf', [options.tokenBalance ?? 2500000n]);
      if (tx.data?.slice(0, 10) === tokenAbi.getFunction('symbol')!.selector) return tokenAbi.encodeFunctionResult('symbol', [options.tokenSymbol ?? 'USDC']);
      if (tx.data?.slice(0, 10) === tokenAbi.getFunction('decimals')!.selector) return tokenAbi.encodeFunctionResult('decimals', [options.tokenDecimals ?? 6]);
      return '0x';
    },
    send: async (method: string) => {
      if (method === 'eth_call' && options.failCall) throw new Error('simulation revert');
      return method === 'eth_estimateGas' ? '0x5208' : '0x';
    },
    getBalance: async () => options.nativeBalance ?? 1000000000000000000n,
    getFeeData: async () => ({ gasPrice: 25000000000n, maxFeePerGas: null }),
  } as any;
}

const native = await simulateAvalancheTransfer({ from: sender, to: recipient, amount: '0.1', assetSymbol: 'AVAX' }, mockProvider());
assert.equal(native.status, 'READY_TO_REVIEW');
assert.equal(native.amountRaw, '100000000000000000');
assert.equal(native.blockNumber, 500);

const usdc = await simulateAvalancheTransfer({ from: sender, to: recipient, amount: '2', assetSymbol: 'USDC', token: { address: token, decimals: 6, contractSymbol: 'USDC' } }, mockProvider());
assert.equal(usdc.status, 'READY_TO_REVIEW');
assert.equal(usdc.amountRaw, '2000000');

const lowTokenBalance = await simulateAvalancheTransfer({ from: sender, to: recipient, amount: '3', assetSymbol: 'USDC', token: { address: token, decimals: 6, contractSymbol: 'USDC' } }, mockProvider());
assert.equal(lowTokenBalance.status, 'INSUFFICIENT_ASSET');
await assert.rejects(() => simulateAvalancheTransfer({ from: sender, to: recipient, amount: '1', assetSymbol: 'USDC', token: { address: token, decimals: 6, contractSymbol: 'USDC' } }, mockProvider({ tokenSymbol: 'USDT' })), /AVALANCHE_TOKEN_METADATA_MISMATCH/);
await assert.rejects(() => simulateAvalancheTransfer({ from: sender, to: recipient, amount: '1', assetSymbol: 'USDC', token: { address: token, decimals: 6, contractSymbol: 'USDC' } }, mockProvider({ tokenDecimals: 18 })), /AVALANCHE_TOKEN_METADATA_MISMATCH/);
const lowGas = await simulateAvalancheTransfer({ from: sender, to: recipient, amount: '0.1', assetSymbol: 'AVAX' }, mockProvider({ nativeBalance: 100000000000000000n }));
assert.equal(lowGas.status, 'INSUFFICIENT_GAS');
await assert.rejects(() => simulateAvalancheTransfer({ from: sender, to: recipient, amount: '1', assetSymbol: 'AVAX' }, mockProvider({ chainId: 1 })), /AVALANCHE_RPC_CHAIN_ID_MISMATCH/);
await assert.rejects(() => simulateAvalancheTransfer({ from: sender, to: recipient, amount: '1', assetSymbol: 'AVAX' }, mockProvider({ failCall: true })), /simulation revert/);

console.log('Avalanche transfer preflight tests passed.');
