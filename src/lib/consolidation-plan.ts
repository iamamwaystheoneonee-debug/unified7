import { ethers } from 'ethers';
import { ETHEREUM_USDC } from './native-usdc-receipt.js';

// Circle-issued native USDC only. https://developers.circle.com/stablecoins/usdc-contract-addresses
const nativeUsdc = new Map<bigint, string>([
  [1n, ETHEREUM_USDC],
  [10n, '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85'],
  [8453n, '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'],
  [42161n, '0xaf88d065e77c8cC2239327C5EDb3A432268e5831']
]);
const token = new ethers.Interface([
  'function balanceOf(address account) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function transfer(address recipient, uint256 amount) returns (bool)'
]);

export interface ConsolidationPlan {
  chainId: bigint;
  source: string;
  destination: string;
  block: number;
  ethBalance: bigint;
  usdcBalance: bigint;
  usdcContract: string;
  steps: Array<{asset: 'ETH' | 'USDC'; amount: bigint; maxFee: bigint}>;
  warnings: string[];
}

/** Observations only. Amounts are in base units and fee reserves are in wei. */
export async function planConsolidation(
  provider: ethers.Provider, source: string, destination: string
): Promise<ConsolidationPlan> {
  source = ethers.getAddress(source);
  destination = ethers.getAddress(destination);
  const { chainId } = await provider.getNetwork();
  const contract = nativeUsdc.get(chainId);
  if (!contract) throw new Error('UNSUPPORTED_ETH_USDC_NETWORK');
  const usdcContract = ethers.getAddress(contract);
  if (source === destination || [source, destination].some(a =>
    a === ethers.ZeroAddress || [...nativeUsdc.values()].some(c => c.toLowerCase() === a.toLowerCase()))) {
    throw new Error('INVALID_CONSOLIDATION_ADDRESS');
  }
  const block = await provider.getBlockNumber();
  const read = async (name: string, args: string[]): Promise<bigint> => {
    const raw = await provider.call({to: usdcContract, data: token.encodeFunctionData(name, args), blockTag: block});
    if (!ethers.isHexString(raw, 32)) throw new Error('INVALID_USDC_RESPONSE');
    return token.decodeFunctionResult(name, raw)[0];
  };
  const [ethBalance, usdcBalance, decimals, code, fromCode, toCode] = await Promise.all([
    provider.getBalance(source, block), read('balanceOf', [source]), read('decimals', []),
    provider.getCode(usdcContract, block), provider.getCode(source, block), provider.getCode(destination, block)
  ]);
  if (code === '0x' || decimals !== 6n) throw new Error('INVALID_NATIVE_USDC');
  const plan: ConsolidationPlan = {
    chainId, source, destination, block, ethBalance, usdcBalance, usdcContract, steps: [],
    warnings: ['Bridged USDC, USDC.e, wrapped ETH and other tokens are excluded. Balances do not prove control.']
  };
  if (chainId !== 1n) {
    plan.warnings.push('Inventory only. Require a chain-specific quote including L1 data fees.');
  } else if (fromCode !== '0x' || toCode !== '0x') {
    plan.warnings.push('Contract or delegated account detected. Review account-specific transfer rules.');
  } else if (ethBalance > 0n || usdcBalance > 0n) {
    const usdc = usdcBalance > 0n;
    if (usdc) plan.warnings.push('Re-quote ETH only after the USDC receipt is finalized and reconciled.');
    const fees = await provider.getFeeData();
    const price = fees.maxFeePerGas ?? fees.gasPrice;
    if (!price || price <= 0n) throw new Error('FEE_QUOTE_UNAVAILABLE');
    const request = usdc
      ? {from: source, to: usdcContract, data: token.encodeFunctionData('transfer', [destination, usdcBalance])}
      : {from: source, to: destination, value: 1n};
    try {
      const gas = await provider.estimateGas(request);
      if (gas < 21000n) throw new Error('INVALID_GAS_ESTIMATE');
      // Round up a 25% gas buffer and 20% price buffer. Never assume an estimate guarantees inclusion.
      const maxFee = ((gas * 125n + 99n) / 100n) * ((price * 120n + 99n) / 100n);
      if (usdc ? ethBalance >= maxFee : ethBalance > maxFee) {
        plan.steps.push({asset: usdc ? 'USDC' : 'ETH', amount: usdc ? usdcBalance : ethBalance - maxFee, maxFee});
      } else {
        plan.warnings.push('Insufficient ETH for the fee reserve. No transfer proposed.');
      }
    } catch {
      plan.warnings.push('Gas estimation failed. No transfer proposed.');
    }
  }
  if ((await provider.getNetwork()).chainId !== chainId) throw new Error('NETWORK_CHANGED');
  return plan;
}
