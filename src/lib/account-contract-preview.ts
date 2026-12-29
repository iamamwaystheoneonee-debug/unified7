/** Account-scoped, ephemeral ERC-20-style contract observations, never an asset import. */
import { FetchRequest, JsonRpcProvider, Interface, formatUnits } from 'ethers';
import { buildEvmWatchTargetsFromUserWallets, type EvmChainId, type EvmWatchTarget } from './multi-chain-watch-sync';
import { getSortedEndpointsForChain } from './rpc-fallback';

const CHAIN_NAMES: Record<EvmChainId, string> = { 1: 'Ethereum', 10: 'Optimism', 56: 'BNB', 137: 'Polygon', 42161: 'Arbitrum', 8453: 'Base', 43114: 'Avalanche' };
const MAX_CANDIDATES = 50;
const MAX_CALL_GAS = 500_000n;
const address = (value: unknown) => typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) &&
  !/^0x0{40}$/i.test(value) ? value.toLowerCase() : null;
const isChain = (chain: unknown): chain is EvmChainId => typeof chain === 'number' && Object.hasOwn(CHAIN_NAMES, chain);
const ABI = new Interface(['function balanceOf(address) view returns (uint256)', 'function decimals() view returns (uint8)']);

export type ContractPreviewRequest = { walletId: string; chainId: EvmChainId; contracts: string[] };
export function parseContractPreviewRequest(body: unknown): ContractPreviewRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('INVALID_CONTRACT_BATCH');
  const row = body as Record<string, unknown>;
  if (Object.keys(row).some(key => !['walletId', 'chainId', 'contracts'].includes(key)) ||
      typeof row.walletId !== 'string' || !row.walletId.trim() || row.walletId.length > 160 ||
      !isChain(row.chainId) || !Array.isArray(row.contracts) || !row.contracts.length || row.contracts.length > MAX_CANDIDATES) {
    throw Error('INVALID_CONTRACT_BATCH');
  }
  const canonical = row.contracts.map(address);
  if (canonical.some(value => value === null)) throw Error('INVALID_CONTRACT_BATCH');
  return { walletId: row.walletId, chainId: row.chainId, contracts: [...new Set(canonical as string[])] };
}

export function resolveContractPreviewTarget(userId: string, walletId: string, rows: unknown): EvmWatchTarget | null {
  if (!userId || !walletId || !Array.isArray(rows)) return null;
  const matching = rows.filter(row => row && row.id === walletId &&
    (row.userId ?? row.user_id) === userId &&
    (row.userId === undefined || row.user_id === undefined || row.userId === row.user_id));
  if (matching.length !== 1 || !address(matching[0].publicAddressEthereum || matching[0].public_address_ethereum)) return null;
  return buildEvmWatchTargetsFromUserWallets(matching)[1][0] ?? null;
}

type Block = { number: number; hash: string; timestamp: number };
type Reader = {
  getNetwork: () => Promise<number>;
  getBlock: (tag: string | number) => Promise<Block | null>;
  balanceOf: (contract: string, owner: string, height: number) => Promise<bigint>;
  decimals: (contract: string, height: number) => Promise<number>;
};
type Entry = { contractAddress: string; status: 'POSITIVE' | 'ZERO' | 'UNKNOWN'; rawAmount: string | null;
  decimals: number | null; formattedAmount: string | null; error: string | null };
const unknown = (contractAddress: string, error: string): Entry => ({
  contractAddress, status: 'UNKNOWN', rawAmount: null, decimals: null, formattedAmount: null, error,
});
const validBlock = (block: Block | null): block is Block => !!block && Number.isSafeInteger(block.number) &&
  block.number >= 0 && /^0x[0-9a-f]{64}$/i.test(block.hash) && Number.isSafeInteger(block.timestamp);

export async function scanContractPreview(chainId: EvmChainId, target: EvmWatchTarget, contracts: string[], reader: Reader, signal?: AbortSignal) {
  // Validate again at the service boundary; no callers can bypass request bounds.
  contracts = parseContractPreviewRequest({ walletId: target.addressId, chainId, contracts }).contracts;
  if (!address(target.address) || !['AUTHENTICATED_USER_WALLET_RECORD', 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'].includes(target.addressEvidence)) throw Error('INVALID_TARGET');
  const finality = chainId === 1 || chainId === 43114 ? 'FINALIZED' : 'LATEST';
  const finish = (entries: Entry[], block: Block | null) => {
    const coverage = { requested: entries.length, positive: entries.filter(e => e.status === 'POSITIVE').length,
      zero: entries.filter(e => e.status === 'ZERO').length, unknown: entries.filter(e => e.status === 'UNKNOWN').length };
    return { status: coverage.unknown === entries.length ? 'FAILED' : entries.some(e => e.error) ? 'PARTIAL' : 'SUCCESS',
      walletId: target.addressId, address: target.address, addressEvidence: target.addressEvidence, chainId,
      block, finality, observedAt: new Date().toISOString(), coverage, entries,
      evidence: 'CANDIDATE_RPC_READ_AT_BLOCK', spendability: 'NOT_ASSERTED', tokenStandard: 'UNVERIFIED',
      balancesChanged: false, scope: 'SUBMITTED_CONTRACTS_ONLY' };
  };
  const failed = (code: string) => finish(contracts.map(contract => unknown(contract, code)), null);
  try {
    if (signal?.aborted || await reader.getNetwork() !== chainId) return failed('RPC_CHAIN_UNAVAILABLE');
    const block = await reader.getBlock(finality === 'FINALIZED' ? 'finalized' : 'latest');
    if (!validBlock(block)) return failed('BLOCK_METADATA_UNAVAILABLE');
    const entries = new Array<Entry>(contracts.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(6, contracts.length) }, async () => {
      while (next < contracts.length) {
        const index = next++;
        const contractAddress = contracts[index];
        if (signal?.aborted) { entries[index] = unknown(contractAddress, 'SCAN_DEADLINE'); continue; }
        let raw: bigint;
        try {
          raw = await reader.balanceOf(contractAddress, target.address, block.number);
          if (typeof raw !== 'bigint' || raw < 0n || raw >= 2n ** 256n) throw Error('INVALID_RPC_RESULT');
        } catch { entries[index] = unknown(contractAddress, 'BALANCE_READ_FAILED'); continue; }
        if (!raw) {
          entries[index] = { contractAddress, status: 'ZERO', rawAmount: '0', decimals: null, formattedAmount: null, error: null };
          continue;
        }
        const entry: Entry = { contractAddress, status: 'POSITIVE', rawAmount: raw.toString(), decimals: null, formattedAmount: null, error: null };
        try {
          if (signal?.aborted) throw Error('SCAN_DEADLINE');
          const decimals = await reader.decimals(contractAddress, block.number);
          if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) throw Error('INVALID_DECIMALS');
          const formatted = formatUnits(raw, decimals);
          entry.decimals = decimals; entry.formattedAmount = formatted;
        } catch { entry.error = 'METADATA_UNAVAILABLE'; }
        entries[index] = entry;
      }
    }));
    if (signal?.aborted) return failed('SCAN_DEADLINE');
    const confirmed = await reader.getBlock(block.number);
    if (!validBlock(confirmed) || confirmed.number !== block.number || confirmed.hash.toLowerCase() !== block.hash.toLowerCase()) {
      return failed('BLOCK_HASH_CHANGED_OR_UNAVAILABLE');
    }
    return finish(entries, block);
  } catch { return failed('RPC_SCAN_FAILED'); }
}

/** Provider URL is exclusively server-selected; request fields cannot direct network access. */
export async function previewAccountContracts(request: ContractPreviewRequest, target: EvmWatchTarget) {
  const url = process.env['EVM_RPC_URL_' + request.chainId] || getSortedEndpointsForChain(CHAIN_NAMES[request.chainId])[0];
  if (!url) return scanContractPreview(request.chainId, target, request.contracts, {
    getNetwork: async () => -1, getBlock: async () => null, balanceOf: async () => { throw Error(); }, decimals: async () => { throw Error(); },
  });
  const transport = new FetchRequest(url);
  transport.timeout = 6000;
  const provider = new JsonRpcProvider(transport, undefined, { staticNetwork: false, cacheTimeout: -1 });
  const controller = new AbortController();
  const timer = setTimeout(() => { controller.abort(); provider.destroy(); }, 40000);
  const readWord = async (contract: string, method: string, args: string[], blockTag: number) => {
    const result = await provider.call({ to: contract, data: ABI.encodeFunctionData(method, args), blockTag, gasLimit: MAX_CALL_GAS });
    // An EOA / empty bytecode returns 0x, not a valid 32-byte ABI word.
    if (!/^0x[0-9a-f]{64}$/i.test(result)) throw Error('INVALID_ABI_WORD');
    return BigInt(result);
  };
  try {
    return await scanContractPreview(request.chainId, target, request.contracts, {
      getNetwork: async () => Number((await provider.getNetwork()).chainId),
      getBlock: async tag => {
        const block = await provider.getBlock(tag);
        return block?.hash ? { number: block.number, hash: block.hash, timestamp: block.timestamp } : null;
      },
      balanceOf: (contract, owner, height) => readWord(contract, 'balanceOf', [owner], height),
      decimals: async (contract, height) => Number(await readWord(contract, 'decimals', [], height)),
    }, controller.signal);
  } finally { clearTimeout(timer); provider.destroy(); }
}
