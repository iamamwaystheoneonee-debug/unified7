import * as bitcoin from 'bitcoinjs-lib';

export type BitcoinAuditStatus = 'MATCHED' | 'CHAIN_CONSISTENT' | 'DISCREPANCY' | 'UNVERIFIED';
export type BitcoinAuditNetwork = 'mainnet' | 'testnet';

export interface BitcoinUtxoAuditOptions {
  address: string;
  expectedLedgerSats: number | null;
  network?: BitcoinAuditNetwork;
  baseUrl?: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  /** Maximum recent transactions to retrieve across confirmed and mempool history. */
  maxHistoryTransactions?: number;
}

export interface BitcoinUtxoAuditOutput {
  txid: string;
  vout: number;
  valueSats: number;
  confirmed: true;
  blockHeight: number;
}

export interface BitcoinUtxoAuditResult {
  status: BitcoinAuditStatus;
  network: BitcoinAuditNetwork;
  address: string;
  provider: 'mempool.space Esplora';
  checkedAt: string;
  tipHeight: number | null;
  tipHash: string | null;
  confirmedUtxoCount: number;
  unconfirmedUtxoCount: number;
  confirmedBalanceSats: number | null;
  expectedLedgerSats: number | null;
  varianceSats: number | null;
  chainStatsBalanceSats: number | null;
  utxos: BitcoinUtxoAuditOutput[];
  /** Missing in older caller-created audit objects; new scans always provide it. */
  transactionHistory?: BitcoinTransactionHistory;
  errors: string[];
}

export type BitcoinUtxoAuditScanResult = BitcoinUtxoAuditResult & {
  transactionHistory: BitcoinTransactionHistory;
};

export type BitcoinTransactionHistoryStatus = 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE';
export type BitcoinTransactionConfirmationStatus = 'CONFIRMED' | 'UNCONFIRMED';
export type BitcoinTransactionDirection = 'INCOMING' | 'OUTGOING' | 'SELF_OR_NO_NET_CHANGE' | 'UNKNOWN';
export type BitcoinTransactionHistoryError =
  | 'PROVIDER_RATE_LIMITED'
  | 'PROVIDER_UNAVAILABLE'
  | 'MALFORMED_PROVIDER_RESPONSE'
  | 'PROVIDER_COUNTS_UNAVAILABLE'
  | 'PROVIDER_HISTORY_INCOMPLETE'
  | 'HISTORY_LIMIT_REACHED'
  | 'HISTORY_SCAN_NOT_REQUESTED'
  | 'CHAIN_TIP_CHANGED_DURING_HISTORY_SCAN'
  | 'DUPLICATE_TRANSACTION';

export interface BitcoinTransactionObservation {
  txid: string;
  confirmationStatus: BitcoinTransactionConfirmationStatus;
  confirmations: number | null;
  blockHeight: number | null;
  blockHash: string | null;
  blockTime: number | null;
  observedAt: string;
  direction: BitcoinTransactionDirection;
  netAmountSats: number | null;
}

export interface BitcoinTransactionHistory {
  status: BitcoinTransactionHistoryStatus;
  transactions: BitcoinTransactionObservation[];
  scannedCount: number;
  expectedCount: number | null;
  pagesRead: number;
  maxTransactions: number;
  hasMore: boolean;
  errors: BitcoinTransactionHistoryError[];
}

interface EsploraUtxo {
  txid?: unknown;
  vout?: unknown;
  value?: unknown;
  status?: {
    confirmed?: unknown;
    block_height?: unknown;
  };
}

interface EsploraAddress {
  chain_stats?: {
    funded_txo_sum?: unknown;
    spent_txo_sum?: unknown;
    tx_count?: unknown;
  };
  mempool_stats?: {
    tx_count?: unknown;
  };
}

interface EsploraTransaction {
  txid?: unknown;
  vin?: Array<{
    is_coinbase?: unknown;
    prevout?: { scriptpubkey_address?: unknown; value?: unknown } | null;
  }>;
  vout?: Array<{ scriptpubkey_address?: unknown; value?: unknown }>;
  status?: {
    confirmed?: unknown;
    block_height?: unknown;
    block_hash?: unknown;
    block_time?: unknown;
  };
}

const ESPLORA_HISTORY_PAGE_SIZE = 25;
const MAX_TRANSACTION_HISTORY_LIMIT = 100;

function transactionHistoryLimit(value: number | undefined): number {
  if (value === 0) return 0;
  if (value === undefined || !Number.isFinite(value)) return MAX_TRANSACTION_HISTORY_LIMIT;
  return Math.max(1, Math.min(MAX_TRANSACTION_HISTORY_LIMIT, Math.floor(value)));
}

function readTransactionCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function normalizeEsploraTransaction(
  value: EsploraTransaction,
  address: string,
  tipHeight: number,
  observedAt: string
): BitcoinTransactionObservation {
  const txid = typeof value?.txid === 'string' ? value.txid.toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(txid)) throw new Error('MALFORMED_TRANSACTION_ID');
  if (!Array.isArray(value.vin) || !Array.isArray(value.vout) || typeof value.status?.confirmed !== 'boolean') {
    throw new Error('MALFORMED_TRANSACTION_SHAPE');
  }

  const confirmed = value.status.confirmed;
  const blockHeight = confirmed ? readTransactionCount(value.status.block_height) : null;
  const blockHash = typeof value.status.block_hash === 'string' ? value.status.block_hash.toLowerCase() : null;
  if (confirmed && (!blockHeight || blockHeight > tipHeight || !blockHash || !/^[a-f0-9]{64}$/.test(blockHash))) {
    throw new Error('MALFORMED_CONFIRMED_TRANSACTION_STATUS');
  }
  const blockTimeValue = readTransactionCount(value.status.block_time);
  const blockTime = confirmed && blockTimeValue !== null ? blockTimeValue : null;

  let netAmount = 0n;
  let amountKnown = true;
  for (const input of value.vin) {
    if (input?.is_coinbase === true) continue;
    const previousOutput = input?.prevout;
    if (!previousOutput || typeof previousOutput.scriptpubkey_address !== 'string') {
      amountKnown = false;
      continue;
    }
    const valueSats = safeSats(previousOutput.value, `input value in ${txid}`);
    if (previousOutput.scriptpubkey_address === address) netAmount -= BigInt(valueSats);
  }
  for (const output of value.vout) {
    const valueSats = safeSats(output?.value, `output value in ${txid}`);
    if (typeof output?.scriptpubkey_address !== 'string') {
      if (valueSats > 0) amountKnown = false;
      continue;
    }
    if (output.scriptpubkey_address === address) netAmount += BigInt(valueSats);
  }

  const netAmountSats = amountKnown && netAmount <= BigInt(Number.MAX_SAFE_INTEGER) && netAmount >= BigInt(Number.MIN_SAFE_INTEGER)
    ? Number(netAmount)
    : null;
  const direction: BitcoinTransactionDirection = netAmountSats === null ? 'UNKNOWN'
    : netAmountSats > 0 ? 'INCOMING'
      : netAmountSats < 0 ? 'OUTGOING' : 'SELF_OR_NO_NET_CHANGE';

  return {
    txid,
    confirmationStatus: confirmed ? 'CONFIRMED' : 'UNCONFIRMED',
    confirmations: confirmed && blockHeight ? tipHeight - blockHeight + 1 : 0,
    blockHeight,
    blockHash: confirmed ? blockHash : null,
    blockTime,
    observedAt,
    direction,
    netAmountSats
  };
}

async function scanAddressTransactionHistory(options: {
  address: string;
  baseUrl: string;
  fetcher: typeof fetch;
  signal?: AbortSignal;
  tipHeight: number;
  tipHash: string;
  chainTransactionCount: number | null;
  mempoolTransactionCount: number | null;
  maxTransactions: number;
}): Promise<BitcoinTransactionHistory> {
  const expectedCount = options.chainTransactionCount !== null && options.mempoolTransactionCount !== null &&
    Number.isSafeInteger(options.chainTransactionCount + options.mempoolTransactionCount)
    ? options.chainTransactionCount + options.mempoolTransactionCount : null;
  const history: BitcoinTransactionHistory = {
    status: 'UNAVAILABLE', transactions: [], scannedCount: 0,
    expectedCount,
    pagesRead: 0, maxTransactions: options.maxTransactions, hasMore: false, errors: []
  };
  if (history.expectedCount === null) history.errors.push('PROVIDER_COUNTS_UNAVAILABLE');

  const observedAt = new Date().toISOString();
  const transactions = new Map<string, BitcoinTransactionObservation>();
  let cursor: string | null = null;
  let confirmedPagesRead = 0;
  let confirmedScanned = 0;
  let failed = false;

  const readPage = async (path: string): Promise<EsploraTransaction[] | null> => {
    try {
      const response = await safeFetch(options.fetcher, options.baseUrl + path, options.signal);
      if (response.status === 429) {
        history.errors.push('PROVIDER_RATE_LIMITED');
        return null;
      }
      if (!response.ok) {
        history.errors.push('PROVIDER_UNAVAILABLE');
        return null;
      }
      const body: unknown = await response.json();
      if (!Array.isArray(body)) {
        history.errors.push('MALFORMED_PROVIDER_RESPONSE');
        return null;
      }
      return body as EsploraTransaction[];
    } catch {
      history.errors.push('PROVIDER_UNAVAILABLE');
      return null;
    }
  };

  while (transactions.size < options.maxTransactions &&
    (options.chainTransactionCount === null || confirmedScanned < options.chainTransactionCount)) {
    const path = cursor
      ? `/address/${encodeURIComponent(options.address)}/txs/chain/${encodeURIComponent(cursor)}`
      : `/address/${encodeURIComponent(options.address)}/txs/chain`;
    const pageResponse = await readPage(path);
    confirmedPagesRead++;
    if (!pageResponse) { failed = true; break; }
    if (pageResponse.length > ESPLORA_HISTORY_PAGE_SIZE) history.errors.push('MALFORMED_PROVIDER_RESPONSE');
    const page = pageResponse.slice(0, ESPLORA_HISTORY_PAGE_SIZE);
    if (page.length === 0) {
      if (options.chainTransactionCount === null || confirmedScanned < options.chainTransactionCount) {
        history.errors.push('PROVIDER_HISTORY_INCOMPLETE');
      }
      break;
    }

    const availableSlots = options.maxTransactions - transactions.size;
    for (const raw of page.slice(0, availableSlots)) {
      try {
        const observation = normalizeEsploraTransaction(raw, options.address, options.tipHeight, observedAt);
        if (transactions.has(observation.txid)) {
          history.errors.push('DUPLICATE_TRANSACTION');
          continue;
        }
        transactions.set(observation.txid, observation);
        if (observation.confirmationStatus === 'CONFIRMED') confirmedScanned++;
      } catch {
        history.errors.push('MALFORMED_PROVIDER_RESPONSE');
      }
    }

    const lastTxid = page[page.length - 1]?.txid;
    if (typeof lastTxid !== 'string' || !/^[a-f0-9]{64}$/i.test(lastTxid)) {
      history.errors.push('MALFORMED_PROVIDER_RESPONSE');
      failed = true;
      break;
    }
    cursor = lastTxid.toLowerCase();

    if (transactions.size >= options.maxTransactions) break;
    if (page.length < ESPLORA_HISTORY_PAGE_SIZE &&
      (options.chainTransactionCount === null || confirmedScanned < options.chainTransactionCount)) {
      history.errors.push('PROVIDER_HISTORY_INCOMPLETE');
      break;
    }
    if (confirmedPagesRead >= Math.ceil(options.maxTransactions / ESPLORA_HISTORY_PAGE_SIZE) &&
      (options.chainTransactionCount === null || confirmedScanned < options.chainTransactionCount)) break;
  }

  if (!failed && transactions.size < options.maxTransactions &&
    (options.mempoolTransactionCount === null || options.mempoolTransactionCount > 0)) {
    const mempool = await readPage(`/address/${encodeURIComponent(options.address)}/txs/mempool`);
    if (!mempool) {
      failed = true;
    } else {
      const availableSlots = options.maxTransactions - transactions.size;
      if (mempool.length > availableSlots) history.errors.push('HISTORY_LIMIT_REACHED');
      for (const raw of mempool.slice(0, availableSlots)) {
        try {
          const observation = normalizeEsploraTransaction(raw, options.address, options.tipHeight, observedAt);
          const existing = transactions.get(observation.txid);
          if (existing) {
            if (existing.confirmationStatus === 'UNCONFIRMED' && observation.confirmationStatus === 'CONFIRMED') {
              transactions.set(observation.txid, observation);
            } else {
              history.errors.push('DUPLICATE_TRANSACTION');
            }
            continue;
          }
          transactions.set(observation.txid, observation);
        } catch {
          history.errors.push('MALFORMED_PROVIDER_RESPONSE');
        }
      }
    }
  }

  try {
    const finalTipResponse = await safeFetch(options.fetcher, options.baseUrl + '/blocks/tip/hash', options.signal);
    if (finalTipResponse.status === 429) {
      history.errors.push('PROVIDER_RATE_LIMITED');
    } else if (!finalTipResponse.ok) {
      history.errors.push('PROVIDER_UNAVAILABLE');
    } else {
      const finalTipHash = (await finalTipResponse.text()).trim().toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(finalTipHash)) {
        history.errors.push('MALFORMED_PROVIDER_RESPONSE');
      } else if (finalTipHash !== options.tipHash) {
        history.errors.push('CHAIN_TIP_CHANGED_DURING_HISTORY_SCAN');
        for (const observation of transactions.values()) {
          if (observation.confirmationStatus === 'CONFIRMED') observation.confirmations = null;
        }
      }
    }
  } catch {
    history.errors.push('PROVIDER_UNAVAILABLE');
  }

  if (transactions.size >= options.maxTransactions &&
    (history.expectedCount === null || transactions.size < history.expectedCount)) {
    history.errors.push('HISTORY_LIMIT_REACHED');
  }
  if (history.expectedCount !== null && transactions.size < history.expectedCount &&
    !history.errors.includes('HISTORY_LIMIT_REACHED') &&
    !history.errors.includes('PROVIDER_RATE_LIMITED') &&
    !history.errors.includes('PROVIDER_UNAVAILABLE')) {
    history.errors.push('PROVIDER_HISTORY_INCOMPLETE');
  }

  history.transactions = [...transactions.values()];
  history.scannedCount = history.transactions.length;
  history.pagesRead = confirmedPagesRead;
  history.hasMore = history.errors.includes('HISTORY_LIMIT_REACHED') || (history.expectedCount === null
    ? true
    : history.scannedCount < history.expectedCount);
  history.errors = [...new Set(history.errors)];
  if (history.errors.length === 0 && history.expectedCount === history.scannedCount) {
    history.status = 'COMPLETE';
  } else if (history.scannedCount > 0) {
    history.status = 'PARTIAL';
  } else if (history.expectedCount === 0 && history.errors.length === 0) {
    history.status = 'COMPLETE';
  } else {
    history.status = 'UNAVAILABLE';
  }
  return history;
}

/**
 * Convert a persisted BTC decimal balance to satoshis without rounding.
 * Values with more than eight decimal places or outside the safe integer
 * range are rejected rather than silently adjusted.
 */
export function btcBalanceToSats(value: unknown): number | null {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/.test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  try {
    const sats = BigInt(whole) * 100_000_000n + BigInt((fraction + '00000000').slice(0, 8));
    return sats <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(sats) : null;
  } catch {
    return null;
  }
}

function safeSats(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid ${label}: expected a non-negative safe integer in satoshis.`);
  }
  return value;
}

async function safeFetch(fetcher: typeof fetch, url: string, signal?: AbortSignal): Promise<Response> {
  const controller = signal ? null : new AbortController();
  const timeout = controller ? setTimeout(() => controller.abort(), 12_000) : null;
  try {
    return await fetcher(url, {
      method: 'GET',
      headers: { accept: 'application/json, text/plain' },
      signal: signal || controller?.signal
    });
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

/**
 * Read-only Bitcoin address audit. It never signs, reserves, or broadcasts transactions.
 * MATCHED is emitted only when the confirmed Esplora UTXO sum, Esplora confirmed
 * address statistics, and caller-supplied ledger amount all agree exactly.
 */
export async function auditBitcoinAddressUtxos(
  options: BitcoinUtxoAuditOptions
): Promise<BitcoinUtxoAuditScanResult> {
  const network = options.network ?? 'mainnet';
  const baseUrl = (options.baseUrl ?? (
    network === 'testnet'
      ? 'https://mempool.space/testnet/api'
      : 'https://mempool.space/api'
  )).replace(/\/$/, '');
  const fetcher = options.fetcher ?? fetch;
  const maxHistoryTransactions = transactionHistoryLimit(options.maxHistoryTransactions);
  const errors: string[] = [];
  const result: BitcoinUtxoAuditScanResult = {
    status: 'UNVERIFIED',
    network,
    address: options.address,
    provider: 'mempool.space Esplora',
    checkedAt: new Date().toISOString(),
    tipHeight: null,
    tipHash: null,
    confirmedUtxoCount: 0,
    unconfirmedUtxoCount: 0,
    confirmedBalanceSats: null,
    expectedLedgerSats: options.expectedLedgerSats,
    varianceSats: null,
    chainStatsBalanceSats: null,
    utxos: [],
    transactionHistory: {
      status: 'UNAVAILABLE', transactions: [], scannedCount: 0, expectedCount: null,
      pagesRead: 0, maxTransactions: maxHistoryTransactions, hasMore: false,
      errors: [maxHistoryTransactions === 0 ? 'HISTORY_SCAN_NOT_REQUESTED' : 'PROVIDER_UNAVAILABLE']
    },
    errors
  };

  try {
    if (options.expectedLedgerSats !== null && (!Number.isSafeInteger(options.expectedLedgerSats) || options.expectedLedgerSats < 0)) {
      throw new Error('expectedLedgerSats must be null or a non-negative safe integer.');
    }
    const bitcoinNetwork = network === 'testnet' ? bitcoin.networks.testnet : bitcoin.networks.bitcoin;
    try {
      bitcoin.address.toOutputScript(options.address, bitcoinNetwork);
    } catch {
      throw new Error(`Invalid Bitcoin address for ${network}.`);
    }

    const [heightResponse, hashResponse, utxoResponse, addressResponse] = await Promise.all([
      safeFetch(fetcher, `${baseUrl}/blocks/tip/height`, options.signal),
      safeFetch(fetcher, `${baseUrl}/blocks/tip/hash`, options.signal),
      safeFetch(fetcher, `${baseUrl}/address/${encodeURIComponent(options.address)}/utxo`, options.signal),
      safeFetch(fetcher, `${baseUrl}/address/${encodeURIComponent(options.address)}`, options.signal)
    ]);

    const responses = [
      ['tip height', heightResponse],
      ['tip hash', hashResponse],
      ['UTXO set', utxoResponse],
      ['address statistics', addressResponse]
    ] as const;
    for (const [label, response] of responses) {
      if (!response.ok) throw new Error(`Esplora ${label} request failed (HTTP ${response.status}).`);
    }

    const [heightText, hashText, utxoPayload, addressPayload] = await Promise.all([
      heightResponse.text(),
      hashResponse.text(),
      utxoResponse.json() as Promise<EsploraUtxo[]>,
      addressResponse.json() as Promise<EsploraAddress>
    ]);

    const tipHeight = Number(heightText.trim());
    const tipHash = hashText.trim().toLowerCase();
    if (!Number.isSafeInteger(tipHeight) || tipHeight <= 0) throw new Error('Esplora returned an invalid tip height.');
    if (!/^[a-f0-9]{64}$/.test(tipHash)) throw new Error('Esplora returned an invalid tip block hash.');
    if (!Array.isArray(utxoPayload)) throw new Error('Esplora UTXO response was not an array.');
    if (!addressPayload || typeof addressPayload !== 'object' || !addressPayload.chain_stats) {
      throw new Error('Esplora address statistics are missing chain_stats.');
    }

    const fundedSats = safeSats(addressPayload.chain_stats.funded_txo_sum, 'confirmed funded total');
    const spentSats = safeSats(addressPayload.chain_stats.spent_txo_sum, 'confirmed spent total');
    const chainTransactionCount = readTransactionCount(addressPayload.chain_stats.tx_count);
    const mempoolTransactionCount = readTransactionCount(addressPayload.mempool_stats?.tx_count);
    if (spentSats > fundedSats) throw new Error('Esplora confirmed spent total exceeds funded total.');
    const chainStatsBalanceSats = fundedSats - spentSats;

    const seen = new Set<string>();
    const confirmed: BitcoinUtxoAuditOutput[] = [];
    let unconfirmedCount = 0;
    for (const entry of utxoPayload) {
      if (!entry || typeof entry !== 'object') throw new Error('Esplora returned a malformed UTXO entry.');
      const txid = typeof entry.txid === 'string' ? entry.txid.toLowerCase() : '';
      if (!/^[a-f0-9]{64}$/.test(txid)) throw new Error('Esplora returned a UTXO with an invalid transaction ID.');
      if (!Number.isSafeInteger(entry.vout) || (entry.vout as number) < 0) throw new Error(`Invalid vout for UTXO ${txid}.`);
      const outpoint = `${txid}:${entry.vout}`;
      if (seen.has(outpoint)) throw new Error(`Duplicate outpoint returned by Esplora: ${outpoint}.`);
      seen.add(outpoint);
      const valueSats = safeSats(entry.value, `UTXO value for ${outpoint}`);
      if (valueSats === 0) throw new Error(`Zero-value UTXO returned for ${outpoint}.`);
      if (entry.status?.confirmed !== true) {
        unconfirmedCount++;
        continue;
      }
      const blockHeight = entry.status.block_height;
      if (!Number.isSafeInteger(blockHeight) || (blockHeight as number) <= 0 || (blockHeight as number) > tipHeight) {
        throw new Error(`Invalid confirmation height for UTXO ${outpoint}.`);
      }
      confirmed.push({ txid, vout: entry.vout as number, valueSats, confirmed: true, blockHeight: blockHeight as number });
    }

    const confirmedBalanceSats = confirmed.reduce((sum, utxo) => {
      const next = sum + utxo.valueSats;
      if (!Number.isSafeInteger(next)) throw new Error('Confirmed UTXO total exceeds safe integer range.');
      return next;
    }, 0);

    // The address responses are not block-pinned by Esplora. Re-read the tip
    // after all data is received and refuse to certify a mixed-block snapshot.
    const finalTipResponse = await safeFetch(fetcher, `${baseUrl}/blocks/tip/hash`, options.signal);
    if (!finalTipResponse.ok) throw new Error(`Esplora final tip check failed (HTTP ${finalTipResponse.status}).`);
    const finalTipHash = (await finalTipResponse.text()).trim().toLowerCase();
    if (finalTipHash !== tipHash) throw new Error('Bitcoin chain tip changed during the audit; retry for a consistent snapshot.');

    result.tipHeight = tipHeight;
    result.tipHash = tipHash;
    result.confirmedUtxoCount = confirmed.length;
    result.unconfirmedUtxoCount = unconfirmedCount;
    result.confirmedBalanceSats = confirmedBalanceSats;
    result.chainStatsBalanceSats = chainStatsBalanceSats;
    result.varianceSats = options.expectedLedgerSats === null ? null : confirmedBalanceSats - options.expectedLedgerSats;
    result.utxos = confirmed;

    if (confirmedBalanceSats !== chainStatsBalanceSats) {
      errors.push('Confirmed UTXO sum does not equal Esplora confirmed address statistics.');
      result.status = 'DISCREPANCY';
    } else if (options.expectedLedgerSats !== null && confirmedBalanceSats !== options.expectedLedgerSats) {
      errors.push('Confirmed blockchain UTXO sum does not equal the supplied ledger balance.');
      result.status = 'DISCREPANCY';
    } else {
      result.status = options.expectedLedgerSats === null ? 'CHAIN_CONSISTENT' : 'MATCHED';
    }
    if (maxHistoryTransactions === 0) {
      result.transactionHistory = {
        status: 'UNAVAILABLE', transactions: [], scannedCount: 0, expectedCount: null,
        pagesRead: 0, maxTransactions: 0, hasMore: false, errors: ['HISTORY_SCAN_NOT_REQUESTED']
      };
    } else {
      result.transactionHistory = await scanAddressTransactionHistory({
        address: options.address, baseUrl, fetcher, signal: options.signal, tipHeight, tipHash,
        chainTransactionCount, mempoolTransactionCount, maxTransactions: maxHistoryTransactions
      });
    }
    return result;
  } catch (error) {
    errors.push(error instanceof Error ? error.message : 'Unknown Bitcoin UTXO audit failure.');
    result.status = 'UNVERIFIED';
    return result;
  }
}
