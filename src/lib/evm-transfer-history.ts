/**
 * Bounded, read-only EVM transfer-history observations.
 *
 * Uses an injected Alchemy-compatible indexed-RPC fetcher. This module never
 * signs, broadcasts, or changes balances. A returned transfer is evidence that
 * the provider indexed an event; it is not proof of ownership or spendability.
 */
export type EvmTransferDirection = 'INCOMING' | 'OUTGOING' | 'SELF';

export interface EvmTransferObservation {
  id: string;
  transactionHash: string;
  chainId: number;
  direction: EvmTransferDirection;
  asset: string;
  value: string | null;
  contractAddress: string | null;
  blockNumber: number;
  blockTimestamp: string | null;
  confirmations: number;
  confirmationEvidence: 'OBSERVED_IN_BLOCK';
  finality: 'NOT_ASSERTED';
  source: 'ALCHEMY_INDEXED_RPC';
}

export interface EvmTransferHistoryResult {
  status: 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE';
  observations: EvmTransferObservation[];
  pagesRead: number;
  errors: Array<'PROVIDER_ERROR' | 'MALFORMED_RESPONSE' | 'PAGINATION_STALLED' | 'PAGE_LIMIT_REACHED'>;
  fromBlock: string;
  toBlock: string;
}

export interface AlchemyTransferPage {
  transfers?: unknown;
  pageKey?: unknown;
}

export interface AlchemyTransferFilter {
  fromBlock: string;
  toBlock: string;
  fromAddress?: string;
  toAddress?: string;
  category: Array<'external' | 'erc20'>;
  withMetadata: true;
  excludeZeroValue: true;
  maxCount: string;
  pageKey?: string;
}

export type EvmTransferPageFetcher = (filter: AlchemyTransferFilter) => Promise<AlchemyTransferPage>;

interface ScanOptions {
  chainId: number;
  address: string;
  fromBlock: string;
  toBlock: string;
  latestBlock: number;
  fetchPage: EvmTransferPageFetcher;
  pageSize?: number;
  maxPagesPerDirection?: number;
}

function parseBlock(value: unknown): number | null {
  if (typeof value !== 'string' || !/^0x[0-9a-f]+$/i.test(value)) return null;
  const parsed = Number.parseInt(value.slice(2), 16);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function safeText(value: unknown, maxLength = 128): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

function transferIdentity(transfer: Record<string, unknown>): string {
  const uniqueId = safeText(transfer.uniqueId, 256);
  if (uniqueId) return uniqueId.toLowerCase();
  const raw = transfer.rawContract && typeof transfer.rawContract === 'object'
    ? transfer.rawContract as Record<string, unknown> : {};
  return [
    safeText(transfer.hash, 128).toLowerCase(),
    safeText(transfer.logIndex, 32).toLowerCase(),
    safeText(raw.address, 64).toLowerCase(),
    safeText(transfer.from, 64).toLowerCase(),
    safeText(transfer.to, 64).toLowerCase(),
    safeText(transfer.value, 64),
    safeText(transfer.asset, 32).toUpperCase()
  ].join(':');
}

function normalizeTransfer(
  transfer: Record<string, unknown>,
  chainId: number,
  watchedAddress: string,
  latestBlock: number
): EvmTransferObservation | null {
  const hash = safeText(transfer.hash, 128);
  const from = safeText(transfer.from, 64).toLowerCase();
  const to = safeText(transfer.to, 64).toLowerCase();
  const blockNumber = parseBlock(transfer.blockNum);
  if (!/^0x[0-9a-f]{64}$/i.test(hash) || !/^0x[0-9a-f]{40}$/.test(from) ||
      !/^0x[0-9a-f]{40}$/.test(to) || (from !== watchedAddress && to !== watchedAddress) ||
      blockNumber === null || blockNumber > latestBlock) return null;

  const raw = transfer.rawContract && typeof transfer.rawContract === 'object'
    ? transfer.rawContract as Record<string, unknown> : {};
  const contractAddress = safeText(raw.address, 64);
  const asset = safeText(transfer.asset, 32).toUpperCase() || (contractAddress ? 'TOKEN' : 'ETH');
  const value = typeof transfer.value === 'number' && Number.isFinite(transfer.value) && transfer.value >= 0
    ? String(transfer.value) : null;
  const direction: EvmTransferDirection = from === watchedAddress && to === watchedAddress
    ? 'SELF' : to === watchedAddress ? 'INCOMING' : 'OUTGOING';
  const metadata = transfer.metadata && typeof transfer.metadata === 'object'
    ? transfer.metadata as Record<string, unknown> : {};
  const timestamp = safeText(metadata.blockTimestamp, 64);
  const parsedTimestamp = timestamp && Number.isFinite(Date.parse(timestamp)) ? new Date(timestamp).toISOString() : null;

  return {
    id: transferIdentity(transfer),
    transactionHash: hash.toLowerCase(),
    chainId,
    direction,
    asset,
    value,
    contractAddress: /^0x[0-9a-f]{40}$/i.test(contractAddress) ? contractAddress.toLowerCase() : null,
    blockNumber,
    blockTimestamp: parsedTimestamp,
    confirmations: Math.max(0, latestBlock - blockNumber + 1),
    confirmationEvidence: 'OBSERVED_IN_BLOCK',
    finality: 'NOT_ASSERTED',
    source: 'ALCHEMY_INDEXED_RPC'
  };
}


export interface AlchemyIndexedRpcClient {
  send(method: string, params: unknown[]): Promise<unknown>;
}

/** Adapt an ethers JsonRpcProvider-like client to the scanner's injectable fetcher. */
export function createAlchemyTransferPageFetcher(
  provider: AlchemyIndexedRpcClient
): EvmTransferPageFetcher {
  return async (filter) => {
    const response = await provider.send('alchemy_getAssetTransfers', [filter]);
    if (!response || typeof response !== 'object') {
      throw new Error('ALCHEMY_TRANSFER_RESPONSE_INVALID');
    }
    const payload = response as Record<string, unknown>;
    if (!Array.isArray(payload.transfers) ||
        (payload.pageKey !== undefined && typeof payload.pageKey !== 'string')) {
      throw new Error('ALCHEMY_TRANSFER_RESPONSE_INVALID');
    }
    return {
      transfers: payload.transfers,
      ...(typeof payload.pageKey === 'string' ? { pageKey: payload.pageKey } : {})
    };
  };
}

/**
 * Reads incoming and outgoing indexed transfers independently. Pagination and
 * total work are bounded for each direction; incomplete pages remain PARTIAL.
 */
export async function scanBoundedEvmTransferHistory(options: ScanOptions): Promise<EvmTransferHistoryResult> {
  const pageSize = Math.min(50, Math.max(1, Math.trunc(options.pageSize ?? 25)));
  const maxPages = Math.min(4, Math.max(1, Math.trunc(options.maxPagesPerDirection ?? 4)));
  const address = options.address.trim().toLowerCase();
  const base = {
    fromBlock: options.fromBlock,
    toBlock: options.toBlock,
    category: ['external', 'erc20'] as Array<'external' | 'erc20'>,
    withMetadata: true as const,
    excludeZeroValue: true as const,
    maxCount: '0x' + pageSize.toString(16)
  };
  const observations = new Map<string, EvmTransferObservation>();
  const errors = new Set<EvmTransferHistoryResult['errors'][number]>();
  let pagesRead = 0;
  let completedDirections = 0;

  const fromBlockNumber = parseBlock(options.fromBlock);
  const toBlockNumber = parseBlock(options.toBlock);
  if (!/^0x[0-9a-f]{40}$/.test(address) || fromBlockNumber === null ||
      toBlockNumber === null || fromBlockNumber > toBlockNumber ||
      !Number.isSafeInteger(options.latestBlock) || options.latestBlock < 0 ||
      toBlockNumber > options.latestBlock) {
    return { status: 'UNAVAILABLE', observations: [], pagesRead: 0, errors: ['MALFORMED_RESPONSE'], fromBlock: options.fromBlock, toBlock: options.toBlock };
  }

  for (const direction of ['incoming', 'outgoing'] as const) {
    let pageKey: string | undefined;
    const seenPageKeys = new Set<string>();
    let directionComplete = false;

    for (let page = 0; page < maxPages; page++) {
      let response: AlchemyTransferPage;
      try {
        response = await options.fetchPage({
          ...base,
          ...(direction === 'incoming' ? { toAddress: address } : { fromAddress: address }),
          ...(pageKey ? { pageKey } : {})
        });
        pagesRead++;
      } catch {
        errors.add('PROVIDER_ERROR');
        break;
      }

      if (!response || !Array.isArray(response.transfers) ||
          (response.pageKey !== undefined && typeof response.pageKey !== 'string')) {
        errors.add('MALFORMED_RESPONSE');
        break;
      }

      for (const item of response.transfers) {
        if (!item || typeof item !== 'object') {
          errors.add('MALFORMED_RESPONSE');
          continue;
        }
        const normalized = normalizeTransfer(item as Record<string, unknown>, options.chainId, address, options.latestBlock);
        if (!normalized) {
          errors.add('MALFORMED_RESPONSE');
          continue;
        }
        observations.set(normalized.id, normalized);
      }

      const nextKey = typeof response.pageKey === 'string' && response.pageKey.length > 0
        ? response.pageKey : undefined;
      if (!nextKey) {
        directionComplete = true;
        break;
      }
      if (seenPageKeys.has(nextKey)) {
        errors.add('PAGINATION_STALLED');
        break;
      }
      seenPageKeys.add(nextKey);
      pageKey = nextKey;
      if (page === maxPages - 1) errors.add('PAGE_LIMIT_REACHED');
    }

    if (directionComplete) completedDirections++;
  }

  const status = completedDirections === 2 && errors.size === 0
    ? 'COMPLETE'
    : observations.size > 0 ? 'PARTIAL' : 'UNAVAILABLE';

  return {
    status,
    observations: [...observations.values()].sort((a, b) =>
      b.blockNumber - a.blockNumber || a.transactionHash.localeCompare(b.transactionHash)),
    pagesRead,
    errors: [...errors],
    fromBlock: options.fromBlock,
    toBlock: options.toBlock
  };
}


import { JsonRpcProvider } from 'ethers';
import { getSortedEndpointsForChain } from './rpc-fallback';

const EVM_HISTORY_CHAINS: Record<number, { env: string; fallback: string }> = {
  1: { env: 'EVM_RPC_URL_1', fallback: 'Ethereum' },
  10: { env: 'EVM_RPC_URL_10', fallback: 'Optimism' },
  56: { env: 'EVM_RPC_URL_56', fallback: 'BNB' },
  137: { env: 'EVM_RPC_URL_137', fallback: 'Polygon' },
  42161: { env: 'EVM_RPC_URL_42161', fallback: 'Arbitrum' },
  8453: { env: 'EVM_RPC_URL_8453', fallback: 'Base' }
};

/** Production adapter for the bounded scanner. Requires an Alchemy-compatible indexed RPC. */
export async function scanConfiguredEvmTransferHistory(
  chainId: number,
  address: string
): Promise<EvmTransferHistoryResult> {
  const chain = EVM_HISTORY_CHAINS[chainId];
  if (!chain) {
    return { status: 'UNAVAILABLE', observations: [], pagesRead: 0, errors: ['MALFORMED_RESPONSE'], fromBlock: '0x0', toBlock: '0x0' };
  }
  const rpcUrl = process.env[chain.env] || getSortedEndpointsForChain(chain.fallback)[0];
  if (!rpcUrl) {
    return { status: 'UNAVAILABLE', observations: [], pagesRead: 0, errors: ['PROVIDER_ERROR'], fromBlock: '0x0', toBlock: '0x0' };
  }

  let provider: JsonRpcProvider | undefined;
  try {
    provider = new JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true });
    const network = await provider.getNetwork();
    if (Number(network.chainId) !== chainId) {
      return { status: 'UNAVAILABLE', observations: [], pagesRead: 0, errors: ['PROVIDER_ERROR'], fromBlock: '0x0', toBlock: '0x0' };
    }
    const latestBlock = await provider.getBlockNumber();
    const configuredRange = Number.parseInt(process.env.EVM_TX_HISTORY_BLOCK_RANGE || '2000', 10);
    const blockRange = Number.isSafeInteger(configuredRange) ? Math.min(10000, Math.max(1, configuredRange)) : 2000;
    const fromBlock = Math.max(0, latestBlock - blockRange + 1);
    const result = await scanBoundedEvmTransferHistory({
      chainId, address, fromBlock: '0x' + fromBlock.toString(16),
      toBlock: '0x' + latestBlock.toString(16), latestBlock,
      fetchPage: async (filter) => {
        const response = await provider!.send('alchemy_getAssetTransfers', [filter]);
        return {
          transfers: response?.transfers,
          pageKey: response?.pageKey
        };
      }
    });
    return result;
  } catch {
    return { status: 'UNAVAILABLE', observations: [], pagesRead: 0, errors: ['PROVIDER_ERROR'], fromBlock: '0x0', toBlock: '0x0' };
  } finally {
    try { await provider?.destroy(); } catch { /* no state to restore */ }
  }
}
