import { Interface, keccak256, type Provider } from 'ethers';
import { describe, expect, it, vi } from 'vitest';
import { observeU7dReserves } from './check-u7d-reserves';

const u7d = '0x1111111111111111111111111111111111111111';
const custody = '0x2222222222222222222222222222222222222222';
const code = '0x612345';
const input = { u7d, custody, runtimeCodeHash: keccak256(code) };
const tokens = new Interface([
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)',
  'function balanceOf(address) view returns (uint256)',
]);

function provider(chainId = 1n) {
  return {
    getNetwork: vi.fn(async () => ({ chainId })),
    getBlock: vi.fn(async (_tag: string | number) => ({ number: 800, hash: 'finalized-A' })),
    getCode: vi.fn(async () => code),
    call: vi.fn(async ({ to, data }: { to: string; data: string }) => {
      const method = tokens.getFunction(data.slice(0, 10))?.name;
      switch (method) {
        case 'symbol': return tokens.encodeFunctionResult(method, ['U7D']);
        case 'decimals': return tokens.encodeFunctionResult(method, [6n]);
        case 'totalSupply': return tokens.encodeFunctionResult(method, [2_000_000n]);
        case 'balanceOf': return tokens.encodeFunctionResult(method, [3_000_000n]);
        default: throw new Error('Unexpected call');
      }
    }),
  };
}

describe('U7D finalized reserve observations', () => {
  it('pins reads to one finalized Ethereum block and makes no reserve-eligibility claim', async () => {
    const ledger = provider();
    const result = await observeU7dReserves(ledger as unknown as Provider, input);
    expect(result).toMatchObject({
      blockNumber: 800,
      u7d: { address: u7d, totalSupplyRaw: '2000000', decimals: 6 },
      usdc: { custody, balanceRaw: '3000000', decimals: 6 },
      eligibleReserve: null,
      coverage: null,
    });
    expect(ledger.getBlock.mock.calls).toEqual([['finalized'], [800]]);
    expect(ledger.call.mock.calls.every(([call]) => 'blockTag' in call && call.blockTag === 800)).toBe(true);
  });

  it('rejects non-mainnet, unexpected runtime code, changed finality and incompatible decimals', async () => {
    const testnet = provider(11155111n);
    await expect(observeU7dReserves(testnet as unknown as Provider, input)).rejects.toThrow('ETHEREUM_MAINNET');
    expect(testnet.call).not.toHaveBeenCalled();

    const unexpected = provider();
    unexpected.getCode.mockResolvedValueOnce('0x01');
    await expect(observeU7dReserves(unexpected as unknown as Provider, input)).rejects.toThrow('RUNTIME_CODE');

    const changed = provider();
    changed.getBlock.mockImplementation(async (_tag: string | number) =>
      changed.getBlock.mock.calls.length < 2
        ? { number: 800, hash: 'finalized-A' }
        : { number: 800, hash: 'another-block' });
    await expect(observeU7dReserves(changed as unknown as Provider, input)).rejects.toThrow('FINALIZED_BLOCK_CHANGED');

    const wrongDecimals = provider();
    wrongDecimals.call.mockImplementation(async ({ to, data }) => {
      const method = tokens.getFunction(data.slice(0, 10))?.name;
      if (method === 'decimals') return tokens.encodeFunctionResult(method, [18n]);
      return provider().call({ to, data });
    });
    await expect(observeU7dReserves(wrongDecimals as unknown as Provider, input)).rejects.toThrow('TOKEN_METADATA');
  });
});
