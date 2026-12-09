import { Interface, MaxUint256, type Provider } from 'ethers';
import { describe, expect, it, vi } from 'vitest';
import { readAaveAccount } from './aave-v3-account';

const account = '0x1111111111111111111111111111111111111111';
const reserve = '0x2222222222222222222222222222222222222222';
const dataProvider = '0x3333333333333333333333333333333333333333';
const pool = '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2';
const contracts = new Interface([
  'function getPool() view returns (address)',
  'function getPoolDataProvider() view returns (address)',
  'function getUserAccountData(address) view returns (uint256,uint256,uint256,uint256,uint256,uint256)',
  'function getAllReservesTokens() view returns (tuple(string,address)[])',
  'function getUserReserveData(address,address) view returns (uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint40,bool)',
  'function decimals() view returns (uint8)',
]);

function mockProvider(chainId = 1n) {
  const outputs: Record<string, readonly unknown[]> = {
    getPool: [pool],
    getPoolDataProvider: [dataProvider],
    getUserAccountData: [123_000_000n, 0n, 80_000_000n, 8200n, 8000n, MaxUint256],
    getAllReservesTokens: [[['USDC', reserve]]],
    getUserReserveData: [1_230_000n, 0n, 0n, 0n, 0n, 0n, 0n, 0n, true],
    decimals: [6n],
  };
  return {
    getNetwork: vi.fn(async () => ({ chainId })),
    getBlock: vi.fn(async (_tag: number | string) => ({ number: 123, hash: 'block-A' })),
    getCode: vi.fn(async () => '0x6000'),
    call: vi.fn(async ({ data }: { data: string }) => {
      const functionName = contracts.getFunction(data.slice(0, 10))?.name;
      if (!functionName) throw new Error('Unknown contract call');
      return contracts.encodeFunctionResult(functionName, outputs[functionName]);
    }),
  };
}

describe('Aave V3 account observations', () => {
  it('reads verified Ethereum Core account data and positions from one block', async () => {
    const provider = mockProvider();
    const snapshot = await readAaveAccount(provider as unknown as Provider, account);
    expect(snapshot).toMatchObject({
      address: account,
      blockNumber: 123,
      collateralBase: '123000000',
      debtBase: '0',
      availableBorrowsBase: '80000000',
      healthFactorWad: MaxUint256.toString(),
      positions: [{ asset: reserve, symbol: 'USDC', decimals: 6, supplied: 1_230_000n, debt: 0n, collateral: true }],
    });
    expect(provider.call).toHaveBeenCalledTimes(6);
    expect(provider.call.mock.calls.every(([call]) => 'blockTag' in call && call.blockTag === 123)).toBe(true);
  });

  it('rejects another chain and a reorganized observation', async () => {
    const wrongChain = mockProvider(10n);
    await expect(readAaveAccount(wrongChain as unknown as Provider, account)).rejects.toThrow('Ethereum Mainnet');
    expect(wrongChain.call).not.toHaveBeenCalled();
    const reorganized = mockProvider();
    reorganized.getBlock.mockResolvedValueOnce({ number: 123, hash: 'old-block' });
    await expect(readAaveAccount(reorganized as unknown as Provider, account)).rejects.toThrow('Block changed');
  });
});
