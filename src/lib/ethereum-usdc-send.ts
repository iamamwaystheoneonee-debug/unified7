import { Interface, ZeroAddress, isAddress, parseUnits } from 'ethers';
import type { Provider, TransactionRequest } from 'ethers';

// Ethereum mainnet USDC address published by Circle.
export const ETHEREUM_USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const ETHEREUM_TOKENS = {
  USDC: { address: ETHEREUM_USDC, decimals: 6, legacyEmptyReturn: false },
  USDT: { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', decimals: 6, legacyEmptyReturn: true }
} as const;

const token = new Interface([
  'function decimals() view returns (uint8)',
  'function balanceOf(address) view returns (uint256)',
  'function transfer(address,uint256) returns (bool)'
]);

type FeeProvider = Pick<Provider, 'estimateGas' | 'getFeeData' | 'getBalance'>;

async function withEthereumFees(provider: FeeProvider, from: string, request: TransactionRequest, value: bigint) {
  const [gasLimit, fees, nativeBalance] = await Promise.all([
    provider.estimateGas(request), provider.getFeeData(), provider.getBalance(from, 'pending')
  ]);
  if (fees.maxFeePerGas === null || fees.maxPriorityFeePerGas === null) throw new Error('ETHEREUM_FEE_UNAVAILABLE');
  if (nativeBalance < value + gasLimit * fees.maxFeePerGas) throw new Error('INSUFFICIENT_ETH_FOR_TRANSFER_AND_GAS');
  return { ...request, gasLimit, maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas };
}

export async function prepareEthereumNativeSend(
  provider: FeeProvider & Pick<Provider, 'getNetwork'>,
  from: string,
  recipient: string,
  amount: string
) {
  if (!isAddress(recipient) || recipient === ZeroAddress) throw new Error('INVALID_RECIPIENT');
  if (!/^\d+(\.\d{1,18})?$/.test(amount)) throw new Error('INVALID_AMOUNT');
  const value = parseUnits(amount, 18);
  if (value <= 0n) throw new Error('INVALID_AMOUNT');
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error('SEND_NETWORK_MISMATCH');
  return withEthereumFees(provider, from, { from, to: recipient, chainId: 1n, value }, value);
}

export async function prepareEthereumTokenSend(
  provider: Pick<Provider, 'getNetwork' | 'getCode' | 'call' | 'estimateGas' | 'getFeeData' | 'getBalance'>,
  from: string,
  recipient: string,
  amount: string,
  symbol: keyof typeof ETHEREUM_TOKENS
): Promise<TransactionRequest> {
  const { address, decimals: expectedDecimals, legacyEmptyReturn } = ETHEREUM_TOKENS[symbol];
  if (!isAddress(recipient) || recipient === ZeroAddress) throw new Error('INVALID_RECIPIENT');
  if (!new RegExp('^\\d+(\\.\\d{1,' + expectedDecimals + '})?$').test(amount)) throw new Error('INVALID_AMOUNT');
  const units = parseUnits(amount, expectedDecimals);
  if (units <= 0n) throw new Error('INVALID_AMOUNT');
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error('SEND_NETWORK_MISMATCH');
  if (await provider.getCode(address) === '0x') throw new Error(symbol + '_CONTRACT_UNAVAILABLE');
  const [decimals, balance] = await Promise.all([
    provider.call({ to: address, data: token.encodeFunctionData('decimals') }),
    provider.call({ to: address, data: token.encodeFunctionData('balanceOf', [from]) })
  ]);
  if (token.decodeFunctionResult('decimals', decimals)[0] !== BigInt(expectedDecimals)) throw new Error(symbol + '_DECIMALS_MISMATCH');
  if (token.decodeFunctionResult('balanceOf', balance)[0] < units) throw new Error('INSUFFICIENT_' + symbol);
  const request = {
    from, to: address, chainId: 1n, value: 0n,
    data: token.encodeFunctionData('transfer', [recipient, units])
  };
  const simulated = await provider.call(request);
  if (!(legacyEmptyReturn && simulated === '0x') && token.decodeFunctionResult('transfer', simulated)[0] !== true) {
    throw new Error(symbol + '_SIMULATION_FAILED');
  }
  return withEthereumFees(provider, from, request, 0n);
}

export function prepareEthereumUsdcSend(
  provider: Parameters<typeof prepareEthereumTokenSend>[0], from: string, recipient: string, amount: string
) {
  return prepareEthereumTokenSend(provider, from, recipient, amount, 'USDC');
}
