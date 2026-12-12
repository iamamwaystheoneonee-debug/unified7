import { Contract, Interface, JsonRpcProvider, parseEther, parseUnits, type TransactionRequest } from 'ethers';

const ERC20 = new Interface([
  'function transfer(address to,uint256 amount)',
  'function balanceOf(address owner) view returns (uint256)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
]);

export type AvalancheTransferPreflightInput = {
  from: string;
  to: string;
  amount: string;
  assetSymbol: string;
  token?: { address: string; decimals: number; contractSymbol: string };
};

export type AvalancheTransferPreflight = {
  chainId: 43114;
  blockNumber: number;
  blockHash: string;
  assetSymbol: string;
  amountRaw: string;
  gasLimit: string;
  gasPriceWei: string;
  estimatedFeeWei: string;
  nativeBalanceWei: string;
  assetBalanceRaw: string;
  sufficientAssetBalance: boolean;
  sufficientGasBalance: boolean;
  status: 'READY_TO_REVIEW' | 'INSUFFICIENT_ASSET' | 'INSUFFICIENT_GAS';
  simulation: 'CALL_AND_GAS_ESTIMATE_SUCCEEDED';
};

type PreflightProvider = Pick<JsonRpcProvider, 'getNetwork' | 'getBlock' | 'call' | 'getBalance' | 'getFeeData' | 'send'>;

/** Simulate an Avalanche transfer against the latest finalized state. This never signs or broadcasts. */
export async function simulateAvalancheTransfer(
  input: AvalancheTransferPreflightInput,
  provider: PreflightProvider = new JsonRpcProvider(process.env.EVM_RPC_URL_43114 || 'https://api.avax.network/ext/bc/C/rpc', 43114),
): Promise<AvalancheTransferPreflight> {
  if (!/^0x[0-9a-f]{40}$/i.test(input.from) || !/^0x[0-9a-f]{40}$/i.test(input.to) ||
      !/^(0|[1-9]\d*)(\.\d+)?$/.test(input.amount) || Number(input.amount) <= 0 ||
      (input.token && (!/^0x[0-9a-f]{40}$/i.test(input.token.address) || !Number.isInteger(input.token.decimals) || input.token.decimals < 0 || input.token.decimals > 255 ||
        typeof input.token.contractSymbol !== 'string' || !input.token.contractSymbol.trim() || input.token.contractSymbol.length > 32))) {
    throw new Error('INVALID_AVALANCHE_PREFLIGHT_INPUT');
  }
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== 43114) throw new Error('AVALANCHE_RPC_CHAIN_ID_MISMATCH');
  const block = await provider.getBlock('finalized');
  if (!block?.hash || !Number.isSafeInteger(block.number)) throw new Error('AVALANCHE_FINALIZED_HEIGHT_UNAVAILABLE');

  if (input.token) {
    const tokenContract = new Contract(input.token.address, ERC20, provider as any);
    const [symbol, decimals] = await Promise.all([
      tokenContract.symbol({ blockTag: block.number }) as Promise<string>,
      tokenContract.decimals({ blockTag: block.number }) as Promise<bigint>,
    ]);
    if (symbol !== input.token.contractSymbol || Number(decimals) !== input.token.decimals) {
      throw new Error('AVALANCHE_TOKEN_METADATA_MISMATCH');
    }
  }

  const amount = input.token ? parseUnits(input.amount, input.token.decimals) : parseEther(input.amount);
  const tx: TransactionRequest = input.token
    ? { from: input.from, to: input.token.address, data: ERC20.encodeFunctionData('transfer', [input.to, amount]), value: 0n }
    : { from: input.from, to: input.to, value: amount };
  await provider.send('eth_call', [
    { ...tx, value: '0x' + BigInt(tx.value as bigint || 0n).toString(16) },
    '0x' + block.number.toString(16),
  ]);
  const estimate = await provider.send('eth_estimateGas', [
    { ...tx, value: '0x' + BigInt(tx.value as bigint || 0n).toString(16) },
    '0x' + block.number.toString(16),
  ]);
  const gasLimit = BigInt(estimate);
  const fees = await provider.getFeeData();
  const gasPrice = fees.maxFeePerGas ?? fees.gasPrice;
  if (gasPrice === null) throw new Error('AVALANCHE_GAS_PRICE_UNAVAILABLE');
  const estimatedFee = gasLimit * gasPrice;
  const nativeBalance = await provider.getBalance(input.from, block.number);
  const assetBalance = input.token
    ? BigInt(await new Contract(input.token.address, ERC20, provider as any).balanceOf(input.from, { blockTag: block.number }))
    : nativeBalance;
  const sufficientAssetBalance = assetBalance >= amount;
  const sufficientGasBalance = nativeBalance >= estimatedFee + (input.token ? 0n : amount);
  return {
    chainId: 43114, blockNumber: block.number, blockHash: block.hash,
    assetSymbol: input.assetSymbol, amountRaw: amount.toString(), gasLimit: gasLimit.toString(),
    gasPriceWei: gasPrice.toString(), estimatedFeeWei: estimatedFee.toString(),
    nativeBalanceWei: nativeBalance.toString(), assetBalanceRaw: assetBalance.toString(),
    sufficientAssetBalance, sufficientGasBalance,
    status: !sufficientAssetBalance ? 'INSUFFICIENT_ASSET' : !sufficientGasBalance ? 'INSUFFICIENT_GAS' : 'READY_TO_REVIEW',
    simulation: 'CALL_AND_GAS_ESTIMATE_SUCCEEDED',
  };
}
