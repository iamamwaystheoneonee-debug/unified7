import assert from 'node:assert/strict';
import { createAlchemyTransferPageFetcher, scanBoundedEvmTransferHistory, type AlchemyTransferFilter } from '../src/lib/evm-transfer-history';

const watched = '0x742d35cc6634c0532925a3b844bc454e4438f44e';
const incomingHash = '0x' + 'a'.repeat(64);
const outgoingHash = '0x' + 'b'.repeat(64);
const calls: AlchemyTransferFilter[] = [];
const result = await scanBoundedEvmTransferHistory({
  chainId: 1,
  address: watched,
  fromBlock: '0x10',
  toBlock: '0x20',
  latestBlock: 32,
  pageSize: 2,
  fetchPage: async (filter) => {
    calls.push(filter);
    if (filter.toAddress) return {
      transfers: [{
        hash: incomingHash, from: '0x1111111111111111111111111111111111111111',
        to: watched, blockNum: '0x1f', asset: 'USDC', value: 4.25,
        rawContract: { address: '0x2222222222222222222222222222222222222222' },
        metadata: { blockTimestamp: '2026-12-01T12:00:00.000Z' }, uniqueId: 'incoming-1'
      }]
    };
    return {
      transfers: [{
        hash: outgoingHash, from: watched,
        to: '0x3333333333333333333333333333333333333333',
        blockNum: '0x1e', asset: 'ETH', value: 0.1,
        metadata: { blockTimestamp: '2026-12-01T12:01:00.000Z' }, uniqueId: 'outgoing-1'
      }]
    };
  }
});
assert.equal(result.status, 'COMPLETE');
assert.equal(result.observations.length, 2);
assert.equal(result.observations.find((item) => item.transactionHash === incomingHash)?.direction, 'INCOMING');
assert.equal(result.observations.find((item) => item.transactionHash === outgoingHash)?.direction, 'OUTGOING');
assert.equal(result.observations[0].finality, 'NOT_ASSERTED');
assert.equal(result.observations[0].confirmations, 2);
assert.equal(calls.length, 2);
assert.equal(calls[0].toAddress, watched);
assert.equal(calls[1].fromAddress, watched);
assert.deepEqual(calls[0].category, ['external', 'erc20']);

let pageCalls = 0;
const bounded = await scanBoundedEvmTransferHistory({
  chainId: 1, address: watched, fromBlock: '0x1', toBlock: '0x20', latestBlock: 32,
  pageSize: 1, maxPagesPerDirection: 2,
  fetchPage: async () => {
    pageCalls++;
    return { transfers: [{ hash: incomingHash, from: watched, to: watched, blockNum: '0x1f', asset: 'ETH', value: 1 }], pageKey: 'next' };
  }
});
assert.equal(pageCalls, 4, 'Both directions are bounded to the configured page count.');
assert.equal(bounded.status, 'PARTIAL');
assert.ok(bounded.errors.includes('PAGE_LIMIT_REACHED'));

const stalled = await scanBoundedEvmTransferHistory({
  chainId: 1, address: watched, fromBlock: '0x1', toBlock: '0x20', latestBlock: 32,
  pageSize: 1,
  fetchPage: async () => ({ transfers: [], pageKey: 'same' })
});
assert.equal(stalled.status, 'UNAVAILABLE');
assert.ok(stalled.errors.includes('PAGINATION_STALLED'));

const unavailable = await scanBoundedEvmTransferHistory({
  chainId: 1, address: watched, fromBlock: '0x20', toBlock: '0x1', latestBlock: 32,
  fetchPage: async () => ({ transfers: [] })
});
assert.equal(unavailable.status, 'UNAVAILABLE');

const rpcCalls: Array<{ method: string; params: unknown[] }> = [];
const rpcFetcher = createAlchemyTransferPageFetcher({
  send: async (method, params) => {
    rpcCalls.push({ method, params });
    return { transfers: [], pageKey: undefined };
  }
});
const rpcPage = await rpcFetcher({
  fromBlock: '0x1', toBlock: '0x2', toAddress: watched,
  category: ['external', 'erc20'], withMetadata: true,
  excludeZeroValue: true, maxCount: '0x19'
});
assert.deepEqual(rpcPage.transfers, []);
assert.equal(rpcCalls[0].method, 'alchemy_getAssetTransfers');
assert.deepEqual(rpcCalls[0].params[0], {
  fromBlock: '0x1', toBlock: '0x2', toAddress: watched,
  category: ['external', 'erc20'], withMetadata: true,
  excludeZeroValue: true, maxCount: '0x19'
});
const malformedRpcFetcher = createAlchemyTransferPageFetcher({
  send: async () => ({ transfers: 'not-an-array' })
});
await assert.rejects(() => malformedRpcFetcher({
  fromBlock: '0x1', toBlock: '0x2', category: ['external'],
  withMetadata: true, excludeZeroValue: true, maxCount: '0x1'
}), /ALCHEMY_TRANSFER_RESPONSE_INVALID/);

console.log('PASS: bounded EVM indexed transfer history handles direction, normalization, confirmation depth, pagination limits, and provider failures.');
