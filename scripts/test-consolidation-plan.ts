import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from 'ethers';
import { planConsolidation } from '../src/lib/consolidation-plan.js';
import { ETHEREUM_USDC } from '../src/lib/native-usdc-receipt.js';

const source = '0x' + '11'.repeat(20);
const destination = '0x' + '22'.repeat(20);
const token = new ethers.Interface(['function transfer(address,uint256) returns (bool)']);

function fixture({chainId = 1n, eth = 10_000_000n, usdc = 42n, decimals = 6n, fail = false, change = false, contract = false} = {}) {
  const estimates: ethers.TransactionRequest[] = [];
  let networks = 0;
  const provider = {
    getNetwork: async () => ({chainId: change && networks++ ? 10n : chainId}),
    getBlockNumber: async () => 123,
    getBalance: async (address: string, block: number) => {
      assert.equal(address, source);
      assert.equal(block, 123);
      return eth;
    },
    getCode: async (address: string, block: number) => {
      assert.equal(block, 123);
      return address === source || (address === destination && !contract) ? '0x' : '0x6000';
    },
    call: async ({blockTag, data, to}: ethers.TransactionRequest) => {
      assert.equal(blockTag, 123);
      if (chainId === 1n) assert.equal(to, ETHEREUM_USDC);
      const value = data === '0x313ce567' ? decimals : usdc;
      return ethers.toBeHex(value, 32);
    },
    getFeeData: async () => ({maxFeePerGas: 100n}),
    estimateGas: async (request: ethers.TransactionRequest) => {
      estimates.push(request);
      if (fail) throw new Error('reverted');
      return request.data ? 50000n : 21000n;
    }
  } as unknown as ethers.Provider;
  return {provider, estimates, plan: () => planConsolidation(provider, source, destination)};
}

test('native USDC comes first and never shares a quote with ETH', async () => {
  const {plan, estimates} = fixture();
  const result = await plan();
  assert.equal(result.block, 123);
  assert.deepEqual(result.steps, [{asset:'USDC', amount:42n, maxFee:7_500_000n}]);
  assert.deepEqual(estimates, [{from:source, to:ETHEREUM_USDC, data:token.encodeFunctionData('transfer',[destination,42n])}]);
  assert.match(result.warnings.join(' '), /Re-quote ETH/);
  assert.match(result.warnings.join(' '), /USDC\.e/);
});

test('ETH-only quote deducts both fee buffers', async () => {
  const {steps} = await fixture({usdc:0n}).plan();
  assert.deepEqual(steps,[{asset:'ETH',amount:6_850_000n,maxFee:3_150_000n}]);
});

test('insufficient fees, empty balances, contracts and reverted estimates yield no steps', async () => {
  for (const options of [{eth:1n}, {eth:0n,usdc:0n}, {eth:3_150_000n,usdc:0n}, {contract:true}, {fail:true}]) {
    assert.deepEqual((await fixture(options).plan()).steps, []);
  }
});

test('unsupported and changed networks, invalid decimals and unsafe destinations fail closed', async () => {
  await assert.rejects(fixture({chainId:137n}).plan(), /UNSUPPORTED/);
  await assert.rejects(fixture({change:true}).plan(), /NETWORK_CHANGED/);
  await assert.rejects(fixture({decimals:18n}).plan(), /INVALID_NATIVE_USDC/);
  for (const target of [source, ethers.ZeroAddress, ETHEREUM_USDC]) {
    await assert.rejects(planConsolidation(fixture().provider,source,target), /INVALID_CONSOLIDATION_ADDRESS/);
  }
});

test('ETH rollups remain inventory only until full data fees can be quoted', async () => {
  for (const chainId of [10n,8453n,42161n]) {
    const {plan, estimates} = fixture({chainId});
    const result = await plan();
    assert.equal(result.chainId, chainId);
    assert.equal(result.usdcBalance, 42n);
    assert.deepEqual(result.steps, []);
    assert.deepEqual(estimates, []);
    assert.match(result.warnings.join(' '), /L1 data fees/);
  }
});
