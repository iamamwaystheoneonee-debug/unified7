import { Interface, keccak256, type Provider } from 'ethers';
import { describe, expect, it, vi } from 'vitest';
import { observeU7dReserves, probeCircleMint } from './check-u7d-reserves';

const u7d = '0x1111111111111111111111111111111111111111';
const custody = u7d;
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

describe('U7D reserve observations', () => {
  it('pins all reads to one Ethereum finalized block and leaves eligibility unverified', async () => {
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

  it('rejects external custody and incorrect U7D decimals', async () => {
    const external = provider();
    await expect(observeU7dReserves(external as unknown as Provider, {
      ...input, custody: '0x2222222222222222222222222222222222222222',
    })).rejects.toThrow('designated custody');
    expect(external.getNetwork).not.toHaveBeenCalled();
    const wrong = provider();
    const original = wrong.call.getMockImplementation()!;
    wrong.call.mockImplementation(async (call) => {
      if (call.to === u7d && tokens.getFunction(call.data.slice(0, 10))?.name === 'decimals') {
        return tokens.encodeFunctionResult('decimals', [18n]);
      }
      return original(call);
    });
    await expect(observeU7dReserves(wrong as unknown as Provider, input)).rejects.toThrow('token metadata');
  });

  it('rejects testnet, unexpected runtime code and a changed block', async () => {
    const testnet = provider(11155111n);
    await expect(observeU7dReserves(testnet as unknown as Provider, input)).rejects.toThrow('Ethereum Mainnet');
    expect(testnet.call).not.toHaveBeenCalled();
    const unexpected = provider();
    unexpected.getCode.mockResolvedValueOnce('0x01');
    await expect(observeU7dReserves(unexpected as unknown as Provider, input)).rejects.toThrow('runtime code');
    expect(unexpected.call).not.toHaveBeenCalled();
    const changed = provider();
    changed.getBlock.mockResolvedValueOnce({ number: 800, hash: 'another-block' });
    await expect(observeU7dReserves(changed as unknown as Provider, input)).rejects.toThrow('block changed');
  });

  it('uses a read-only production Circle request without returning provider balances', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { available: [{ amount: '123.00', currency: 'USD' }] } })),
    );
    await expect(probeCircleMint('test-credential', request)).resolves.toBe('authenticated');
    expect(request).toHaveBeenCalledWith('https://api.circle.com/v1/businessAccount/balances',
      expect.objectContaining({
        method: 'GET',
        redirect: 'error',
        headers: { Authorization: 'Bearer test-credential', Accept: 'application/json' },
      }));
    await expect(probeCircleMint(undefined, request)).resolves.toBe('unconfigured');
    expect(request).toHaveBeenCalledTimes(1);
  });
});
