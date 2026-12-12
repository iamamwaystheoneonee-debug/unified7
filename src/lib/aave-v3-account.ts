import { Contract, getAddress, ZeroAddress, Interface, parseUnits, decodeBytes32String, type Provider, type Signer } from "ethers";

const registry = "0x2f39d218133AFaB8F2B819B1066c7E434Ad94E9e";
const registryAbi = ["function getPool() view returns (address)"];
const poolAbi = ["function getUserAccountData(address) view returns (uint256,uint256,uint256,uint256,uint256,uint256)"];

export const AAVE_POOL_ABI = [
  ...poolAbi,
  "function getReservesList() view returns (address[])",
  "function getReserveData(address) view returns (tuple(uint256 configuration,uint128 liquidityIndex,uint128 currentLiquidityRate,uint128 variableBorrowIndex,uint128 currentVariableBorrowRate,uint128 currentStableBorrowRate,uint40 lastUpdateTimestamp,uint16 id,address aTokenAddress,address stableDebtTokenAddress,address variableDebtTokenAddress,address interestRateStrategyAddress,uint128 accruedToTreasury,uint128 unbacked,uint128 isolationModeTotalDebt))",
  "function supply(address asset,uint256 amount,address onBehalfOf,uint16 referralCode)",
  "function withdraw(address asset,uint256 amount,address to) returns (uint256)",
  "function borrow(address asset,uint256 amount,uint256 interestRateMode,uint16 referralCode,address onBehalfOf)",
  "function repay(address asset,uint256 amount,uint256 interestRateMode,address onBehalfOf) returns (uint256)",
  "event Supply(address indexed reserve,address user,address indexed onBehalfOf,uint256 amount,uint16 indexed referralCode)",
  "event Withdraw(address indexed reserve,address indexed user,address indexed to,uint256 amount)",
  "event Borrow(address indexed reserve,address user,address indexed onBehalfOf,uint256 amount,uint256 interestRateMode,uint256 borrowRate,uint16 indexed referralCode)",
  "event Repay(address indexed reserve,address indexed user,address indexed repayer,uint256 amount,bool useATokens)"
];

const tokenAbi = [
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "event Approval(address indexed owner,address indexed spender,uint256 value)"
];

export type AaveAction = 'supply' | 'withdraw' | 'borrow' | 'repay';

export function parseAaveActionAmount(value: string, decimals: number): bigint {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error('AAVE_DECIMALS_INVALID');
  const normalized = String(value);
  if (normalized.length > 80 || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(normalized)) throw new Error('AAVE_AMOUNT_INVALID');
  try {
    const amount = parseUnits(normalized, decimals);
    if (amount <= 0n) throw new Error('AAVE_AMOUNT_INVALID');
    return amount;
  } catch {
    throw new Error('AAVE_AMOUNT_INVALID');
  }
}

export function formatAaveAccountValue(value: string): string {
  if (!/^\d+$/.test(value)) throw new Error('AAVE_ACCOUNT_VALUE_INVALID');
  const units = BigInt(value);
  const whole = (units / 100_000_000n).toString();
  const fraction = (units % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}

export function decodeAaveTokenSymbol(result: string): string {
  const symbolInterface = new Interface(['function symbol() view returns (string)']);
  let symbol = '';
  try { symbol = String(symbolInterface.decodeFunctionResult('symbol', result)[0]); } catch {
    try { symbol = decodeBytes32String(result); } catch { throw new Error('AAVE_TOKEN_SYMBOL_INVALID'); }
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,23}$/.test(symbol)) throw new Error('AAVE_TOKEN_SYMBOL_INVALID');
  return symbol;
}

export interface AaveReservePosition {
  asset: string;
  symbol: string;
  decimals: number;
  supplied: string;
  variableDebt: string;
}

export async function waitForAaveFinality(provider: Pick<Provider, 'getBlock'>, receipt: { blockNumber: number; blockHash: string }, options: {
  timeoutMs?: number;
  pollIntervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
} = {}): Promise<'FINALIZED' | 'PENDING_FINALITY' | 'REORGED'> {
  const timeoutMs = options.timeoutMs ?? 120_000;
  const pollIntervalMs = options.pollIntervalMs ?? 1_500;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  if (!Number.isSafeInteger(receipt.blockNumber) || receipt.blockNumber < 0 || !/^0x[0-9a-f]{64}$/i.test(receipt.blockHash) ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 0 || !Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 1) {
    throw new Error('AAVE_RECEIPT_FINALITY_INPUT_INVALID');
  }
  const deadline = now() + timeoutMs;
  while (true) {
    try {
      const finalized = await provider.getBlock('finalized');
      if (finalized && finalized.number >= receipt.blockNumber) {
        const included = await provider.getBlock(receipt.blockNumber);
        if (included?.hash) return included.hash.toLowerCase() === receipt.blockHash.toLowerCase() ? 'FINALIZED' : 'REORGED';
      }
    } catch {
      // Keep the transaction hash visible and report pending if the finality RPC is unavailable.
    }
    if (now() >= deadline) return 'PENDING_FINALITY';
    await sleep(Math.min(pollIntervalMs, Math.max(0, deadline - now())));
  }
}

// Ethereum Core market only. Public observation, not proof of wallet control.
export async function readAaveAccount(provider: Provider, wallet: string) {
  const address = getAddress(wallet);
  if (address === ZeroAddress) throw new Error("Invalid wallet");
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error("Unsupported Aave network");
  const block = await provider.getBlock("finalized");
  if (!block || !block.hash) throw new Error("Missing finalized block");
  const blockTag = block.number;
  if (await provider.getCode(registry, blockTag) === "0x") throw new Error("Missing Aave registry");
  const pool = getAddress(await new Contract(registry, registryAbi, provider).getPool({ blockTag }));
  if (pool === ZeroAddress || await provider.getCode(pool, blockTag) === "0x") throw new Error("Missing Aave pool");
  const poolContract = new Contract(pool, AAVE_POOL_ABI, provider);
  const [data, reserves] = await Promise.all([
    poolContract.getUserAccountData(address, { blockTag }),
    poolContract.getReservesList({ blockTag })
  ]);
  const positions: AaveReservePosition[] = [];
  const marketAssets: Array<{ asset: string; symbol: string; decimals: number }> = [];
  for (const assetValue of reserves as string[]) {
    const asset = getAddress(assetValue);
    const reserve = await poolContract.getReserveData(asset, { blockTag });
    const aTokenAddress = getAddress(reserve.aTokenAddress ?? reserve[8]);
    const debtAddress = getAddress(reserve.variableDebtTokenAddress ?? reserve[10]);
    if (aTokenAddress === ZeroAddress || debtAddress === ZeroAddress) continue;
    const token = new Contract(asset, tokenAbi, provider);
    const [code, decimals, rawSymbol, supplied, variableDebt] = await Promise.all([
      provider.getCode(asset, blockTag), token.decimals({ blockTag }),
      provider.call({ to: asset, data: token.interface.encodeFunctionData('symbol'), blockTag }),
      new Contract(aTokenAddress, ['function balanceOf(address) view returns (uint256)'], provider).balanceOf(address, { blockTag }),
      new Contract(debtAddress, ['function balanceOf(address) view returns (uint256)'], provider).balanceOf(address, { blockTag })
    ]);
    let symbol: string;
    try { symbol = decodeAaveTokenSymbol(rawSymbol); } catch { continue; }
    if (code === '0x' || !Number.isInteger(Number(decimals)) || Number(decimals) > 36) continue;
    marketAssets.push({ asset, symbol, decimals: Number(decimals) });
    if (supplied > 0n || variableDebt > 0n) positions.push({
      asset, symbol, decimals: Number(decimals), supplied: supplied.toString(), variableDebt: variableDebt.toString()
    });
  }
  if ((await provider.getBlock(blockTag))?.hash !== block.hash) throw new Error("Block changed");
  return { chainId: 1, address, pool, blockNumber: blockTag, blockHash: block.hash,
    observedAt: new Date().toISOString(), ownershipVerified: false,
    collateralBase: data[0].toString(), debtBase: data[1].toString(),
    availableBorrowsBase: data[2].toString(), liquidationThresholdBps: data[3].toString(),
    ltvBps: data[4].toString(), healthFactorWad: data[5].toString(), positions, marketAssets };
}

/**
 * Runs a directly user-approved Aave V3 action through the connected Ethereum
 * signer. Each call is simulated before the wallet prompt; ERC-20 approvals are
 * reduced to exactly the requested amount and protocol receipts are checked for
 * the matching event before success is returned.
 */
export async function executeAaveAction(options: {
  signer: Signer;
  operation: AaveAction;
  asset: string;
  amount: string;
  expectedAuthority: string;
  connectedWalletAddress?: string | null;
}) {
  const { signer, operation } = options;
  const provider = signer.provider;
  if (!provider) throw new Error('AAVE_SIGNER_PROVIDER_REQUIRED');
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error('AAVE_MAINNET_REQUIRED');
  const owner = getAddress(await signer.getAddress());
  if (owner !== getAddress(options.expectedAuthority)) throw new Error('AAVE_SIGNER_AUTHORITY_MISMATCH');
  if (options.connectedWalletAddress && owner !== getAddress(options.connectedWalletAddress)) throw new Error('AAVE_CONNECTED_WALLET_MISMATCH');
  const asset = getAddress(options.asset);
  if (asset === ZeroAddress) throw new Error('AAVE_ASSET_INVALID');

  const registryContract = new Contract(registry, registryAbi, provider);
  if (await provider.getCode(registry) === '0x') throw new Error('AAVE_REGISTRY_UNAVAILABLE');
  const poolAddress = getAddress(await registryContract.getPool());
  if (poolAddress === ZeroAddress || await provider.getCode(poolAddress) === '0x') throw new Error('AAVE_POOL_UNAVAILABLE');
  const pool = new Contract(poolAddress, AAVE_POOL_ABI, signer);
  const reserve = await pool.getReserveData(asset);
  const aTokenAddress = getAddress(reserve.aTokenAddress ?? reserve[8]);
  const variableDebtAddress = getAddress(reserve.variableDebtTokenAddress ?? reserve[10]);
  if (aTokenAddress === ZeroAddress || variableDebtAddress === ZeroAddress || await provider.getCode(asset) === '0x') {
    throw new Error('AAVE_ASSET_NOT_LISTED');
  }

  const token = new Contract(asset, tokenAbi, signer);
  const decimals = Number(await token.decimals());
  const amount = parseAaveActionAmount(options.amount, decimals);
  const humanAmount = options.amount;
  if (operation === 'supply' || operation === 'repay') {
    const balance = BigInt(await token.balanceOf(owner));
    if (balance < amount) throw new Error('AAVE_INSUFFICIENT_TOKEN_BALANCE');
  }
  if (operation === 'withdraw' && BigInt(await new Contract(aTokenAddress, ['function balanceOf(address) view returns (uint256)'], provider).balanceOf(owner)) < amount) {
    throw new Error('AAVE_INSUFFICIENT_SUPPLY_BALANCE');
  }
  if (operation === 'repay' && BigInt(await new Contract(variableDebtAddress, ['function balanceOf(address) view returns (uint256)'], provider).balanceOf(owner)) < amount) {
    throw new Error('AAVE_REPAY_EXCEEDS_VARIABLE_DEBT');
  }

  const actionArgs: Record<AaveAction, unknown[]> = {
    supply: [asset, amount, owner, 0],
    withdraw: [asset, amount, owner],
    borrow: [asset, amount, 2, 0, owner],
    repay: [asset, amount, 2, owner]
  };
  const actionFunction = operation;
  const args = actionArgs[operation];

  if (operation === 'supply' || operation === 'repay') {
    const currentAllowance = BigInt(await token.allowance(owner, poolAddress));
    if (currentAllowance !== amount) {
      if (currentAllowance > 0n) {
        await token.approve.staticCall(poolAddress, 0n);
        const reset = await token.approve(poolAddress, 0n);
        const resetReceipt = await reset.wait(1, 120_000);
      if (!resetReceipt || resetReceipt.status !== 1 || !hasApprovalEvent(resetReceipt.logs, asset, owner, poolAddress, 0n)) {
          throw new Error('AAVE_ALLOWANCE_RESET_UNVERIFIED');
        }
      const resetFinality = await waitForAaveFinality(provider, resetReceipt);
      if (resetFinality === 'REORGED') throw new Error('AAVE_ALLOWANCE_RESET_REORGED');
      if (resetFinality === 'PENDING_FINALITY') return { status: 'PENDING_FINALITY' as const, phase: 'allowance-reset', operation, asset, amount: humanAmount, txHash: resetReceipt.hash, blockNumber: resetReceipt.blockNumber, blockHash: resetReceipt.blockHash, pool: poolAddress };
      }
      await token.approve.staticCall(poolAddress, amount);
      const approval = await token.approve(poolAddress, amount);
      const approvalReceipt = await approval.wait(1, 120_000);
      if (!approvalReceipt || approvalReceipt.status !== 1 || !hasApprovalEvent(approvalReceipt.logs, asset, owner, poolAddress, amount)) {
        throw new Error('AAVE_EXACT_ALLOWANCE_UNVERIFIED');
      }
      const approvalFinality = await waitForAaveFinality(provider, approvalReceipt);
      if (approvalFinality === 'REORGED') throw new Error('AAVE_APPROVAL_REORGED');
      if (approvalFinality === 'PENDING_FINALITY') return { status: 'PENDING_FINALITY' as const, phase: 'allowance-approval', operation, asset, amount: humanAmount, txHash: approvalReceipt.hash, blockNumber: approvalReceipt.blockNumber, blockHash: approvalReceipt.blockHash, pool: poolAddress };
      if (BigInt(await token.allowance(owner, poolAddress)) !== amount) throw new Error('AAVE_ALLOWANCE_NOT_EXACT');
    }
  }

  // Simulate and estimate against the same live contract call before prompting.
  await (pool as any)[actionFunction].staticCall(...args);
  const gasEstimate = BigInt(await (pool as any)[actionFunction].estimateGas(...args));
  const feeData = await provider.getFeeData();
  const feePerGas = feeData.maxFeePerGas ?? feeData.gasPrice;
  if (feePerGas === null) throw new Error('AAVE_FEE_DATA_UNAVAILABLE');
  const gasLimit = (gasEstimate * 120n + 99n) / 100n;
  if (await provider.getBalance(owner) < gasLimit * feePerGas) throw new Error('AAVE_INSUFFICIENT_GAS_BALANCE');
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error('AAVE_MAINNET_REQUIRED');
  const feeOverrides = feeData.maxFeePerGas !== null && feeData.maxPriorityFeePerGas !== null
    ? { maxFeePerGas: feeData.maxFeePerGas, maxPriorityFeePerGas: feeData.maxPriorityFeePerGas }
    : feeData.gasPrice !== null ? { gasPrice: feeData.gasPrice } : {};
  const tx = await (pool as any)[actionFunction](...args, { gasLimit, ...feeOverrides });
  if (tx.from.toLowerCase() !== owner.toLowerCase() || tx.to?.toLowerCase() !== poolAddress.toLowerCase()) {
    throw new Error('AAVE_SIGNED_TRANSACTION_MISMATCH');
  }
  const receipt = await tx.wait(1, 120_000);
  if (!receipt || receipt.status !== 1 || receipt.hash.toLowerCase() !== tx.hash.toLowerCase() || receipt.to?.toLowerCase() !== poolAddress.toLowerCase()) {
    throw new Error('AAVE_RECEIPT_NOT_CONFIRMED');
  }
  if (!hasAaveActionEvent(receipt.logs, poolAddress, operation, asset, owner, amount)) throw new Error('AAVE_ACTION_EVENT_UNVERIFIED');
  const finality = await waitForAaveFinality(provider, receipt);
  if (finality === 'REORGED') throw new Error('AAVE_RECEIPT_BLOCK_REORGED');
  return { status: finality === 'FINALIZED' ? 'SETTLED' as const : 'PENDING_FINALITY' as const, operation, asset, amount: humanAmount, txHash: receipt.hash, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash, pool: poolAddress };
}

const approvalInterface = new Interface(tokenAbi);
function hasApprovalEvent(logs: readonly { topics: readonly string[]; data: string; address: string }[], token: string, owner: string, spender: string, amount: bigint): boolean {
  return logs.some((log) => {
    try {
      const parsed = approvalInterface.parseLog({ topics: [...log.topics], data: log.data });
      return log.address.toLowerCase() === token.toLowerCase() && parsed?.name === 'Approval' &&
        String(parsed.args.owner).toLowerCase() === owner.toLowerCase() &&
        String(parsed.args.spender).toLowerCase() === spender.toLowerCase() && BigInt(parsed.args.value) === amount;
    } catch { return false; }
  });
}

function hasAaveActionEvent(logs: readonly { topics: readonly string[]; data: string; address: string }[], poolAddress: string, operation: AaveAction, asset: string, owner: string, amount: bigint): boolean {
  const eventName = operation === 'supply' ? 'Supply' : operation === 'withdraw' ? 'Withdraw' : operation === 'borrow' ? 'Borrow' : 'Repay';
  const iface = new Interface(AAVE_POOL_ABI);
  return logs.some((log) => {
    try {
      const parsed = iface.parseLog({ topics: [...log.topics], data: log.data });
      if (log.address.toLowerCase() !== poolAddress.toLowerCase() || parsed?.name !== eventName || String(parsed.args.reserve).toLowerCase() !== asset.toLowerCase()) return false;
      if (String(parsed.args.user).toLowerCase() !== owner.toLowerCase()) return false;
      if (operation === 'withdraw' && String(parsed.args.to).toLowerCase() !== owner.toLowerCase()) return false;
      if (operation === 'supply' && String(parsed.args.onBehalfOf).toLowerCase() !== owner.toLowerCase()) return false;
      if (operation === 'borrow' && (String(parsed.args.onBehalfOf).toLowerCase() !== owner.toLowerCase() || BigInt(parsed.args.interestRateMode) !== 2n)) return false;
      if (operation === 'repay' && String(parsed.args.repayer).toLowerCase() !== owner.toLowerCase()) return false;
      const settledAmount = BigInt(parsed.args.amount);
      return operation === 'repay' ? settledAmount > 0n && settledAmount <= amount : settledAmount === amount;
    } catch { return false; }
  });
}
