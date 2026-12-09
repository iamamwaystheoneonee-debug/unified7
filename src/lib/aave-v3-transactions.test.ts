import { Interface, MaxUint256 } from 'ethers';
import { describe, expect, it, vi } from 'vitest';
import { executeAaveAction, type AaveExecution } from './aave-v3-transactions';

const account = '0x1111111111111111111111111111111111111111';
const pool = '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2';
const asset = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const token = new Interface(['function approve(address,uint256)']);
const lending = new Interface([
  'function supply(address,uint256,address,uint16)',
  'function withdraw(address,uint256,address)',
  'function borrow(address,uint256,uint256,uint16,address)',
  'function repay(address,uint256,uint256,address)',
]);

function execution(allowance = 0n) {
  const steps: string[] = [];
  const context: AaveExecution = {
    assertWallet: vi.fn(async () => {}),
    verifyMarket: vi.fn(async () => {}),
    allowance: vi.fn(async () => allowance),
    simulate: vi.fn(async ({ data }) => { steps.push('simulate'); return token.parseTransaction({ data }) ? '0x' : data; }),
    sendAndVerify: vi.fn(async ({ data }) => {
      steps.push('send');
      const approval = token.parseTransaction({ data });
      if (approval) allowance = approval.args[1];
      return '0xconfirmed';
    }),
  };
  return { context, steps };
}

describe('Aave V3 wallet actions', () => {
  it.each([
    ['supply', [asset, 25n, account, 0n]],
    ['withdraw', [asset, 25n, account]],
    ['borrow', [asset, 25n, 2n, 0n, account]],
    ['repay', [asset, 25n, 2n, account]],
  ] as const)('encodes %s and simulates every transaction before sending', async (action, args) => {
    const { context, steps } = execution();
    await executeAaveAction(context, { action, asset, account, pool, amount: 25n });
    const send = vi.mocked(context.sendAndVerify);
    expect(send.mock.lastCall?.[0]).toEqual({
      to: pool, data: lending.encodeFunctionData(action, args), from: account,
    });
    expect(steps).toEqual(action === 'supply' || action === 'repay'
      ? ['simulate', 'send', 'simulate', 'send'] : ['simulate', 'send']);
  });

  it('clears a pre-existing unlimited allowance before approving the exact amount', async () => {
    const { context } = execution(MaxUint256);
    await executeAaveAction(context, { action: 'supply', asset, account, pool, amount: 25n });
    expect(vi.mocked(context.sendAndVerify).mock.calls.slice(0, 2).map(([tx]) =>
      token.decodeFunctionData('approve', tx.data)[1])).toEqual([0n, 25n]);
  });

  it('stops when the wallet changes, simulation reverts, or confirmation fails', async () => {
    for (const failure of ['assertWallet', 'simulate', 'sendAndVerify'] as const) {
      const { context } = execution();
      vi.mocked(context[failure]).mockRejectedValueOnce(new Error('blocked'));
      await expect(executeAaveAction(context, { action: 'supply', asset, account, pool, amount: 25n }))
        .rejects.toThrow('blocked');
      expect(context.sendAndVerify).toHaveBeenCalledTimes(failure === 'sendAndVerify' ? 1 : 0);
    }
  });

  it('rejects unbounded approvals and amounts before calling the wallet', async () => {
    const { context } = execution();
    await expect(executeAaveAction(context, { action: 'supply', asset, account, pool, amount: MaxUint256 }))
      .rejects.toThrow();
    expect(context.assertWallet).not.toHaveBeenCalled();
  });
});
