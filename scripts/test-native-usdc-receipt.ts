import assert from 'node:assert/strict';
import { Interface } from 'ethers';
import { ETHEREUM_USDC, verifyNativeUsdcReceipt } from '../src/lib/native-usdc-receipt';

const wallet = '0x1111111111111111111111111111111111111111';
const recipient = '0x2222222222222222222222222222222222222222';
const hash = '0x' + '12'.repeat(32);
const blockHash = '0x' + '34'.repeat(32);
const amount = 5_000_000n;
const usdc = new Interface([
  'function transfer(address to,uint256 amount) returns (bool)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);
const transfer = usdc.encodeFunctionData('transfer', [recipient, amount]);
const event = usdc.encodeEventLog(usdc.getEvent('Transfer')!, [wallet, recipient, amount]);

function provider(overrides: {
  chainId?: bigint;
  transactionData?: string;
  log?: { address: string; data: string; topics: string[] };
  finalizedNumber?: number;
  canonicalHash?: string;
  confirmations?: number;
} = {}) {
  const receipt = {
    hash,
    status: 1,
    blockNumber: 100,
    blockHash,
    logs: [overrides.log ?? { address: ETHEREUM_USDC, data: event.data, topics: event.topics }],
    confirmations: async () => overrides.confirmations ?? 12,
  };
  return {
    getTransactionReceipt: async () => receipt,
    getTransaction: async () => ({
      chainId: 1n,
      from: wallet,
      to: ETHEREUM_USDC,
      data: overrides.transactionData ?? transfer,
      value: 0n,
      blockHash,
    }),
    getNetwork: async () => ({ chainId: overrides.chainId ?? 1n }),
    getBlock: async (tag: string | number) => tag === 'finalized'
      ? { number: overrides.finalizedNumber ?? 100, hash: blockHash }
      : { number: 100, hash: overrides.canonicalHash ?? blockHash },
  };
}

const verified = await verifyNativeUsdcReceipt(provider() as any, hash, wallet, recipient, amount);
assert.equal(verified.hash, hash);
assert.equal(verified.blockNumber, 100);
await assert.rejects(verifyNativeUsdcReceipt(provider({ finalizedNumber: 99 }) as any, hash, wallet, recipient, amount), /FINALITY_OR_EVENT/);
await assert.rejects(verifyNativeUsdcReceipt(provider({ canonicalHash: '0x' + '56'.repeat(32) }) as any, hash, wallet, recipient, amount), /FINALITY_OR_EVENT/);
await assert.rejects(verifyNativeUsdcReceipt(provider({ transactionData: usdc.encodeFunctionData('transfer', [recipient, amount + 1n]) }) as any, hash, wallet, recipient, amount), /TRANSACTION_MISMATCH/);
await assert.rejects(verifyNativeUsdcReceipt(provider({ chainId: 11155111n }) as any, hash, wallet, recipient, amount), /TRANSACTION_MISMATCH/);
await assert.rejects(verifyNativeUsdcReceipt(provider({ log: { address: ETHEREUM_USDC, data: event.data, topics: event.topics.map((topic, index) => index === 1 ? '0x' + '00'.repeat(32) : topic) } }) as any, hash, wallet, recipient, amount), /FINALITY_OR_EVENT/);
console.log('PASS: native USDC receipt verification requires matching transaction, event and finalized Ethereum inclusion.');
