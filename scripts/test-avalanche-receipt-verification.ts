import assert from 'node:assert/strict';
import { Interface, ZeroAddress } from 'ethers';
import { verifyAvalancheReceipt, type EvmReceiptExpectation } from '../src/lib/evm-receipt-verification';

const transfer = new Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);
const transferCall = new Interface(['function transfer(address to,uint256 value) returns (bool)']);
const hash = '0x' + 'a'.repeat(64);
const blockHash = '0x' + 'b'.repeat(64);
const sender = '0x0000000000000000000000000000000000000001';
const recipient = '0x0000000000000000000000000000000000000002';
const usdc = '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E';
const encoded = transfer.encodeEventLog(transfer.getEvent('Transfer')!, [sender, recipient, 2500000n]);
const expectation: EvmReceiptExpectation = { chainId: 43114, transactionHash: hash, from: sender, to: recipient, amountRaw: '2500000', tokenAddress: usdc };

function mockProvider(overrides: Record<string, unknown> = {}) {
  return {
    getNetwork: async () => ({ chainId: BigInt((overrides.chainId as number | undefined) ?? 43114) }),
    getTransaction: async () => ({ hash, from: sender, to: usdc, value: 0n, chainId: 43114, data: transferCall.encodeFunctionData('transfer', [recipient, 2500000n]), ...(overrides.transaction as object || {}) }),
    getTransactionReceipt: async () => ({
      hash, transactionHash: hash, status: 1, blockNumber: 100, blockHash, gasUsed: 65000n, gasPrice: 25000000000n,
      logs: [{ address: usdc, topics: encoded.topics, data: encoded.data }],
      ...(overrides.receipt as object || {}),
    }),
    getBlock: async (tag: string | number) => tag === 'finalized'
      ? { number: (overrides.finalizedNumber as number | undefined) ?? 100 }
      : { number: 100, hash: overrides.includedHash as string | undefined ?? blockHash },
    destroy: async () => undefined,
  } as any;
}

const settled = await verifyAvalancheReceipt(expectation, () => mockProvider());
assert.equal(settled.status, 'SETTLED');
if (settled.status === 'SETTLED') {
  assert.equal(settled.amountRaw, '2500000');
  assert.equal(settled.tokenAddress, usdc);
  assert.equal(settled.evidence, 'EVM_RECEIPT_AND_FINALIZED_BLOCK');
}
assert.equal((await verifyAvalancheReceipt(expectation, () => mockProvider({ finalizedNumber: 99 }))).status, 'PENDING_FINALITY');
assert.equal((await verifyAvalancheReceipt(expectation, () => mockProvider({ receipt: { status: 0 } }))).status, 'FAILED');
await assert.rejects(() => verifyAvalancheReceipt(expectation, () => mockProvider({ chainId: 1 })), /AVALANCHE_RPC_CHAIN_ID_MISMATCH/);
await assert.rejects(() => verifyAvalancheReceipt(expectation, () => mockProvider({ transaction: { to: ZeroAddress } })), /AVALANCHE_TOKEN_CONTRACT_MISMATCH/);
await assert.rejects(() => verifyAvalancheReceipt(expectation, () => mockProvider({ transaction: { chainId: 1 } })), /AVALANCHE_TRANSACTION_CHAIN_MISMATCH/);
await assert.rejects(() => verifyAvalancheReceipt(expectation, () => mockProvider({ transaction: { data: '0x1234' } })), /AVALANCHE_TOKEN_CALLDATA_INVALID/);
await assert.rejects(() => verifyAvalancheReceipt(expectation, () => mockProvider({ transaction: { data: transferCall.encodeFunctionData('transfer', [sender, 2500000n]) } })), /AVALANCHE_TOKEN_CALLDATA_MISMATCH/);
await assert.rejects(() => verifyAvalancheReceipt({ ...expectation, amountRaw: '1' }, () => mockProvider({
  transaction: { data: transferCall.encodeFunctionData('transfer', [recipient, 1n]) },
})), /AVALANCHE_TOKEN_TRANSFER_EVENT_MISMATCH/);
await assert.rejects(() => verifyAvalancheReceipt(expectation, () => mockProvider({ includedHash: '0x' + 'c'.repeat(64) })), /AVALANCHE_RECEIPT_BLOCK_HASH_UNVERIFIED/);

// Exercise native AVAX value reconciliation too.
const nativeExpectation: EvmReceiptExpectation = { ...expectation, amountRaw: '1000000000000000000', tokenAddress: undefined };
const nativeProvider = mockProvider();
nativeProvider.getTransaction = async () => ({ hash, from: sender, to: recipient, value: 1000000000000000000n, chainId: 43114, data: '0x' });
nativeProvider.getTransactionReceipt = async () => ({ hash, transactionHash: hash, status: 1, blockNumber: 100, blockHash, gasUsed: 21000n, gasPrice: 25000000000n, logs: [] });
assert.equal((await verifyAvalancheReceipt(nativeExpectation, () => nativeProvider)).status, 'SETTLED');

console.log('Avalanche receipt verification tests passed.');
