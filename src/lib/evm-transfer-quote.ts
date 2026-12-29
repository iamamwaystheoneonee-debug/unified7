import { ethers } from 'ethers';

/** Read-only, exact-integer execution fee preview. Never accesses a signer. */
export interface EvmTransferIntent {
  chainId: number;
  from: string;
  recipient: string;
  amount: string;
  token: null | { address: string; decimals: number };
}

export interface EvmTransferQuote {
  identity: string;
  chainId: number;
  from: string;
  recipient: string;
  target: string;
  tokenAddress: string | null;
  decimals: number;
  amountRaw: bigint;
  gasLimit: bigint;
  maxFeeWei: bigint;
  nativeTotalWei: bigint;
  nativeBalance: bigint;
  assetBalance: bigint;
  sufficient: boolean;
  fee: { gasPrice: bigint } | { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint };
  expiresAt: number;
}

const tokenAbi = new ethers.Interface([
  'function decimals() view returns (uint8)',
  'function balanceOf(address owner) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)'
]);

export function normalizeEvmTransferIntent(input: EvmTransferIntent) {
  const { chainId } = input;
  if (!Number.isSafeInteger(chainId) || chainId <= 0) throw new Error('Invalid network.');
  const from = ethers.getAddress(input.from.trim());
  const recipient = ethers.getAddress(input.recipient.trim());
  if (from === ethers.ZeroAddress || recipient === ethers.ZeroAddress) throw new Error('Specify a nonzero sender and recipient.');
  const tokenAddress = input.token ? ethers.getAddress(input.token.address) : null;
  if (tokenAddress === ethers.ZeroAddress) throw new Error('Invalid token contract.');
  const decimals = input.token?.decimals ?? 18;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) throw new Error('Invalid token decimals.');
  if (!/^\d+(?:\.\d+)?$/.test(input.amount.trim())) throw new Error('Enter a positive decimal amount.');
  const amountRaw = ethers.parseUnits(input.amount.trim(), decimals);
  if (amountRaw <= 0n) throw new Error('Enter an amount greater than zero.');
  const identity = JSON.stringify([chainId,from,recipient,tokenAddress,decimals,amountRaw.toString()]);
  return { identity,chainId,from,recipient,tokenAddress,decimals,amountRaw };
}

/** Separate EIP-1559 maximum execution gas from any chain-specific extra fees. */
export async function quoteEvmTransfer(provider: ethers.AbstractProvider, input: EvmTransferIntent,
  now = Date.now): Promise<EvmTransferQuote> {
  const intent = normalizeEvmTransferIntent(input);
  if ((await provider.getNetwork()).chainId !== BigInt(intent.chainId)) throw new Error('RPC network mismatch.');
  const target = intent.tokenAddress ?? intent.recipient;
  let assetBalance: bigint;
  let data = '0x';
  const nativeBalance = await provider.getBalance(intent.from);
  if (intent.tokenAddress) {
    if (await provider.getCode(target) === '0x') throw new Error('Token contract not found on this network.');
    const decimalsResult = await provider.call({ to: target, data: tokenAbi.encodeFunctionData('decimals') });
    const liveDecimals = Number(tokenAbi.decodeFunctionResult('decimals', decimalsResult)[0]);
    if (liveDecimals !== intent.decimals) throw new Error('Token decimals changed; refresh the selected asset.');
    const balanceResult = await provider.call({ to: target, data: tokenAbi.encodeFunctionData('balanceOf', [intent.from]) });
    assetBalance = tokenAbi.decodeFunctionResult('balanceOf', balanceResult)[0];
    data = tokenAbi.encodeFunctionData('transfer', [intent.recipient, intent.amountRaw]);
  } else {
    assetBalance = nativeBalance;
  }
  if (assetBalance < intent.amountRaw) throw new Error('Insufficient asset balance.');
  const fees = await provider.getFeeData();
  let fee: EvmTransferQuote['fee'];
  let maxGasPrice: bigint;
  if (fees.maxFeePerGas !== null && fees.maxPriorityFeePerGas !== null) {
    if (fees.maxFeePerGas <= 0n || fees.maxPriorityFeePerGas < 0n || fees.maxPriorityFeePerGas > fees.maxFeePerGas)
      throw new Error('Invalid live network fee.');
    maxGasPrice = fees.maxFeePerGas;
    fee = { maxFeePerGas: maxGasPrice, maxPriorityFeePerGas: fees.maxPriorityFeePerGas };
  } else {
    if (fees.gasPrice === null || fees.gasPrice <= 0n) throw new Error('Live network fee unavailable.');
    maxGasPrice = fees.gasPrice;
    fee = { gasPrice: maxGasPrice };
  }
  const gasLimit = await provider.estimateGas({from:intent.from,to:target,data,value:intent.tokenAddress ? 0n : intent.amountRaw, ...fee});
  if (gasLimit <= 0n) throw new Error('Live gas estimate unavailable.');
  const maxFeeWei = gasLimit * maxGasPrice;
  const nativeTotalWei = maxFeeWei + (intent.tokenAddress ? 0n : intent.amountRaw);
  return {...intent,target,gasLimit,maxFeeWei,nativeTotalWei,nativeBalance,assetBalance,
    sufficient:nativeBalance >= nativeTotalWei,fee,expiresAt:now()+45_000};
}

/** Re-quote just before submission, without increasing the reviewed execution-fee ceiling. */
export function requireReviewedEvmQuote(reviewed: EvmTransferQuote, fresh: EvmTransferQuote,
  expected: EvmTransferIntent, now = Date.now) {
  const normalized = normalizeEvmTransferIntent(expected);
  if (reviewed.identity !== normalized.identity || fresh.identity !== normalized.identity ||
      reviewed.expiresAt <= now() || fresh.expiresAt <= now())
    throw new Error('Transfer or fee review changed. Review the updated transfer before signing.');
  if (!fresh.sufficient) throw new Error('Insufficient native currency for the amount and network fee.');
  if (fresh.maxFeeWei > reviewed.maxFeeWei)
    throw new Error('Network fee increased. Review the updated transfer before signing.');
  return {chainId:BigInt(fresh.chainId),gasLimit:fresh.gasLimit,...fresh.fee};
}
