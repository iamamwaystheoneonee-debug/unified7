import { getAddress, Interface, MaxUint256, ZeroAddress } from 'ethers';

export const AAVE_ETHEREUM_POOL = '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2';

const poolInterface = new Interface([
  'function supply(address asset,uint256 amount,address onBehalfOf,uint16 referralCode)',
  'function withdraw(address asset,uint256 amount,address to) returns (uint256)',
  'function borrow(address asset,uint256 amount,uint256 interestRateMode,uint16 referralCode,address onBehalfOf)',
  'function repay(address asset,uint256 amount,uint256 interestRateMode,address onBehalfOf) returns (uint256)',
]);
const tokenInterface = new Interface(['function approve(address spender,uint256 amount) returns (bool)']);

export type AaveAction = 'supply' | 'withdraw' | 'borrow' | 'repay';
export type AaveCall = { from: string; to: string; data: string };
export interface AaveExecution {
  assertWallet(): Promise<void>;
  verifyMarket(): Promise<void>;
  allowance(): Promise<bigint>;
  simulate(call: AaveCall): Promise<string>;
  sendAndVerify(call: AaveCall): Promise<string>;
}

export async function executeAaveAction(
  execution: AaveExecution,
  input: { action: AaveAction; asset: string; account: string; pool: string; amount: bigint },
) {
  const { action, amount } = input;
  const asset = getAddress(input.asset);
  const account = getAddress(input.account);
  const pool = getAddress(input.pool);
  if (account === ZeroAddress || asset === ZeroAddress || pool !== AAVE_ETHEREUM_POOL ||
      amount <= 0n || amount >= MaxUint256) {
    throw new Error('Invalid Aave transaction.');
  }

  async function send(to: string, data: string, isApproval = false) {
    await execution.assertWallet();
    await execution.verifyMarket();
    const call = { from: account, to, data };
    const result = await execution.simulate(call);
    if (isApproval && result !== '0x' && !tokenInterface.decodeFunctionResult('approve', result)[0]) {
      throw new Error('Token approval simulation returned false.');
    }
    await execution.assertWallet();
    return execution.sendAndVerify(call);
  }

  const argumentsByAction = {
    supply: [asset, amount, account, 0],
    withdraw: [asset, amount, account],
    borrow: [asset, amount, 2, 0, account],
    repay: [asset, amount, 2, account],
  };

  if (action === 'supply' || action === 'repay') {
    await execution.assertWallet();
    await execution.verifyMarket();
    const allowance = await execution.allowance();
    if (allowance !== amount) {
      if (allowance !== 0n) {
        await send(asset, tokenInterface.encodeFunctionData('approve', [pool, 0n]), true);
        if (await execution.allowance() !== 0n) throw new Error('Allowance reset could not be verified.');
      }
      await send(asset, tokenInterface.encodeFunctionData('approve', [pool, amount]), true);
    }
    if (await execution.allowance() !== amount) throw new Error('Exact token allowance could not be verified.');
  }

  return send(pool, poolInterface.encodeFunctionData(action, argumentsByAction[action]));
}
