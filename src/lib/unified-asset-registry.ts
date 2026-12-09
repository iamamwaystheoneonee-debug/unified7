/**
 * UNIFIED7 read-only asset observation registry.
 *
 * Ledger rows and on-chain observations are intentionally kept as separate
 * sources. This module never adds them together, asserts ownership, or asserts
 * that an observed balance is spendable.
 */
import { createHash } from 'node:crypto';
import type { EvmChainScanResult } from './multi-chain-watch-sync';
import type { BitcoinAuditNetwork, BitcoinTransactionHistoryError, BitcoinTransactionObservation, BitcoinUtxoAuditResult } from './bitcoin-utxo-audit';
import type { SolanaWalletScan } from './solana-wallet-scan';

export type AssetSource = 'INTERNAL_LEDGER' | 'ONCHAIN_RPC' | 'IMPORTED_REGISTRY' | 'PROVIDER_API';
export type AssetSpendability = 'NOT_ASSERTED';
export type ObservationConfirmationStatus =
  | 'BLOCK_PINNED_FINALITY_UNVERIFIED'
  | 'CONFIRMED_UTXO_SUM'
  | 'RPC_CONFIRMED_COMMITMENT'
  | 'NOT_APPLICABLE';
export type UnifiedTransactionHistoryStatus = 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE';

export interface UnifiedBitcoinTransactionObservation {
  id: string;
  source: 'ONCHAIN_RPC';
  network: string;
  symbol: 'BTC';
  txid: string;
  confirmationStatus: 'CONFIRMED' | 'UNCONFIRMED';
  confirmations: number | null;
  blockHeight: number | null;
  blockHash: string | null;
  blockTime: number | null;
  observedAt: string;
  direction: 'INCOMING' | 'OUTGOING' | 'SELF_OR_NO_NET_CHANGE' | 'UNKNOWN';
}

export interface UnifiedTransactionHistorySummary {
  network: string;
  source: 'mempool.space Esplora';
  status: UnifiedTransactionHistoryStatus;
  observationCount: number;
  errors: BitcoinTransactionHistoryError[];
}

export interface UnifiedAssetObservation {
  id: string;
  source: AssetSource;
  network: string;
  chainId: number | null;
  walletRecordId: string | null;
  address: string | null;
  symbol: string;
  contractAddress: string | null;
  decimals: number | null;
  amount: string;
  observedAt: string;
  blockNumber: number | null;
  blockHash: string | null;
  evidence: string;
  addressEvidence: string;
  spendability: AssetSpendability;
  /** Optional for compatibility with previously stored encrypted snapshots. */
  confirmationStatus?: ObservationConfirmationStatus;
  confirmationDetails?: string;
}

export interface UnifiedAssetSnapshot {
  generatedAt: string;
  observations: UnifiedAssetObservation[];
  networks: Array<{ network: string; status: string; observationCount: number; errors: number }>;
  sourceCounts: Record<AssetSource, number>;
  valuation: { status: 'UNAVAILABLE'; currency: 'USD'; total: null };
  ownership: 'NOT_ASSERTED';
  spendability: 'NOT_ASSERTED';
  /** Optional for compatibility with encrypted snapshots created before transaction history was added. */
  transactionObservations?: UnifiedBitcoinTransactionObservation[];
  transactionHistory?: UnifiedTransactionHistorySummary[];
}

function stableId(parts: Array<string | number | null>): string {
  return parts.map((part) => String(part ?? '')).join(':').toLowerCase();
}

export function walletInventoryFingerprint(wallets: Array<Record<string, unknown>>, imports: Array<Record<string, unknown>> = []): string {
  const rows = wallets.map((wallet) => JSON.stringify([
    wallet.id, wallet.assetSymbol ?? wallet.asset_symbol, wallet.balance,
    wallet.publicAddressEthereum ?? wallet.public_address_ethereum,
    wallet.publicAddressBitcoin ?? wallet.public_address_bitcoin,
    wallet.publicAddressSolana ?? wallet.public_address_solana
  ])).sort();
  const hash = createHash('sha256').update(JSON.stringify(rows));
  if (imports.length > 0) hash.update(JSON.stringify(imports));
  return hash.digest('hex');
}

/** Build a unified inventory without conflating internal ledger entries with chain balances. */
export function buildUnifiedAssetSnapshot(
  ledgerWallets: Array<Record<string, unknown>>,
  scans: EvmChainScanResult[],
  bitcoinAudits: Array<{ walletRecordId: string; audit: BitcoinUtxoAuditResult }> = [],
  solanaScans: SolanaWalletScan[] = [],
  providerBalances: Array<{ provider: string; profileType: string; currency: string; amount: number; providerAccountRef?: string; observedAt?: string }> = [],
  generatedAt = new Date().toISOString()
): UnifiedAssetSnapshot {
  const observations: UnifiedAssetObservation[] = [];
  const seen = new Set<string>();
  const uniqueBitcoinAudits = new Map<string, { walletRecordId: string; audit: BitcoinUtxoAuditResult }>();
  for (const item of bitcoinAudits) {
    // Bitcoin Base58 addresses are case-sensitive, so preserve their original spelling here.
    const address = /^(bc1|tb1)/i.test(item.audit.address) ? item.audit.address.toLowerCase() : item.audit.address;
    const key = item.audit.network + ':' + address;
    if (!uniqueBitcoinAudits.has(key)) uniqueBitcoinAudits.set(key, item);
  }
  const watchOnlyWalletIds = new Set(ledgerWallets
    .filter((wallet) => String(wallet.assetSymbol ?? wallet.asset_symbol ?? '').trim().toUpperCase().startsWith('WATCH_'))
    .map((wallet) => String(wallet.id ?? ''))
    .filter(Boolean));
  const addressEvidenceForWallet = (walletRecordId: string): string =>
    watchOnlyWalletIds.has(walletRecordId) || walletRecordId.startsWith('watch-')
      ? 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED'
      : 'AUTHENTICATED_USER_WALLET_RECORD';

  for (const wallet of ledgerWallets) {
    const symbol = String(wallet.assetSymbol ?? wallet.asset_symbol ?? '').trim().toUpperCase();
    if (symbol.startsWith('WATCH_')) continue; // Watch targets are not financial ledger assets.
    const amount = String(wallet.balance ?? '0');
    const walletRecordId = String(wallet.id ?? '');
    if (!symbol || !walletRecordId || walletRecordId.startsWith('watch-') || !/^-?\d+(\.\d+)?$/.test(amount)) continue;
    const id = stableId(['ledger', walletRecordId, symbol]);
    if (seen.has(id)) continue;
    seen.add(id);
    observations.push({
      id, source: 'INTERNAL_LEDGER', network: 'Internal ledger', chainId: null,
      walletRecordId, address: null, symbol, contractAddress: null, decimals: null,
      amount, observedAt: generatedAt, blockNumber: null, blockHash: null,
      evidence: 'INTERNAL_LEDGER_RECORD', addressEvidence: 'NOT_APPLICABLE',
      spendability: 'NOT_ASSERTED', confirmationStatus: 'NOT_APPLICABLE',
      confirmationDetails: 'Internal ledger record; blockchain confirmation was not assessed'
    });
  }

  for (const scan of scans) {
    for (const item of scan.observations) {
      const id = stableId(['chain', item.chainId, item.address.toLowerCase(), item.contractAddress || 'native']);
      if (seen.has(id)) continue;
      seen.add(id);
      observations.push({
        id, source: item.addressEvidence === 'IMPORTED_REGISTRY_UNVERIFIED' ? 'IMPORTED_REGISTRY' : 'ONCHAIN_RPC',
        network: item.chainName, chainId: item.chainId,
        walletRecordId: item.addressId, address: item.address, symbol: item.asset,
        contractAddress: item.contractAddress, decimals: item.decimals,
        amount: item.formattedAmount, observedAt: item.providerObservedAt,
        blockNumber: item.blockNumber, blockHash: item.blockHash,
        evidence: item.evidence, addressEvidence: item.addressEvidence,
        spendability: 'NOT_ASSERTED', confirmationStatus: 'BLOCK_PINNED_FINALITY_UNVERIFIED',
        confirmationDetails: `Balance read at block ${item.blockNumber}; block hash rechecked; finality depth not verified`
      });
    }
  }

  for (const { walletRecordId, audit } of uniqueBitcoinAudits.values()) {
    if (audit.status === 'UNVERIFIED' || audit.confirmedBalanceSats === null) continue;
    const id = `bitcoin:${audit.network}:${audit.address}`;
    const observationId = /^(bc1|tb1)/i.test(audit.address) ? id.toLowerCase() : id;
    if (seen.has(observationId)) continue;
    seen.add(observationId);
    observations.push({
      id: observationId, source: 'ONCHAIN_RPC', network: 'Bitcoin ' + audit.network, chainId: null,
      walletRecordId, address: audit.address, symbol: 'BTC', contractAddress: null, decimals: 8,
      amount: (audit.confirmedBalanceSats / 100_000_000).toFixed(8), observedAt: audit.checkedAt,
      blockNumber: audit.tipHeight, blockHash: audit.tipHash,
      evidence: 'MEMPOOL_ESPLORA_CONFIRMED_UTXO_AUDIT:' + audit.status,
      addressEvidence: addressEvidenceForWallet(walletRecordId), spendability: 'NOT_ASSERTED',
      confirmationStatus: 'CONFIRMED_UTXO_SUM',
      confirmationDetails: `${audit.confirmedUtxoCount} provider-confirmed UTXOs; ${audit.unconfirmedUtxoCount} unconfirmed excluded; audit ${audit.status}`
    });
  }

  for (const scan of solanaScans) {
    for (const item of scan.observations) {
      const id = `solana:${item.network}:${item.address}:${item.mint || 'native'}`;
      if (seen.has(id)) continue;
      seen.add(id);
      observations.push({
        id, source: 'ONCHAIN_RPC', network: item.network, chainId: null,
        walletRecordId: item.addressId, address: item.address, symbol: item.asset,
        contractAddress: item.mint, decimals: item.decimals,
        amount: item.formattedAmount, observedAt: item.observedAt,
        blockNumber: item.slot, blockHash: null, evidence: item.evidence,
        addressEvidence: addressEvidenceForWallet(scan.addressId), spendability: 'NOT_ASSERTED',
        confirmationStatus: 'RPC_CONFIRMED_COMMITMENT',
        confirmationDetails: `Balance read with Solana confirmed commitment at slot ${item.slot}`
      });
    }
  }

  for (const balance of providerBalances) {
    const currency = String(balance.currency || '').trim().toUpperCase();
    if (!currency || !Number.isFinite(balance.amount) || balance.amount < 0) continue;
    const id = stableId(['provider', balance.provider, balance.profileType, currency, balance.providerAccountRef || 'default']);
    if (seen.has(id)) continue;
    seen.add(id);
    observations.push({
      id, source: 'PROVIDER_API', network: String(balance.provider) + ' ' + String(balance.profileType),
      chainId: null, walletRecordId: null, address: null, symbol: currency,
      contractAddress: null, decimals: 2, amount: String(balance.amount),
      observedAt: balance.observedAt || generatedAt, blockNumber: null, blockHash: null,
      evidence: String(balance.provider).toUpperCase() + '_LIVE_BALANCE_API',
      addressEvidence: 'AUTHENTICATED_PROVIDER_CONNECTION', spendability: 'NOT_ASSERTED',
      confirmationStatus: 'NOT_APPLICABLE',
      confirmationDetails: 'Provider balance response; blockchain confirmation does not apply'
    });
  }

  const networks: UnifiedAssetSnapshot['networks'] = scans.map((scan) => ({
    network: scan.chainName, status: scan.status,
    observationCount: scan.observations.length, errors: scan.errors.length
  }));

  networks.push(...solanaScans.map((scan) => ({ network: scan.observations[0]?.network ?? 'Solana', status: scan.status, observationCount: scan.observations.length, errors: scan.errors.length })));
  networks.push(...bitcoinAudits.map(({ audit }) => ({ network: 'Bitcoin ' + audit.network, status: audit.status as any as any, observationCount: audit.confirmedUtxoCount, errors: audit.errors.length })));
  networks.push(...[...new Set(providerBalances.map((balance) => String(balance.provider) + ' ' + String(balance.profileType)))].map((network) => ({ network, status: "LIVE_PROVIDER_RESPONSE" as any as any, observationCount: providerBalances.filter((balance) => String(balance.provider) + ' ' + String(balance.profileType) === network).length, errors: 0 })));

  const transactionMap = new Map<string, {
    observation: UnifiedBitcoinTransactionObservation;
    addresses: Set<string>;
    amountKnown: boolean;
    netAmount: bigint;
  }>();
  const historyByNetwork = new Map<BitcoinAuditNetwork, {
    statuses: UnifiedTransactionHistoryStatus[];
    errors: Set<BitcoinTransactionHistoryError>;
  }>();

  for (const { audit } of uniqueBitcoinAudits.values()) {
    const networkHistory = historyByNetwork.get(audit.network) || { statuses: [], errors: new Set<BitcoinTransactionHistoryError>() };
    networkHistory.statuses.push(audit.transactionHistory?.status || 'UNAVAILABLE');
    audit.transactionHistory?.errors.forEach((error) => networkHistory.errors.add(error));
    historyByNetwork.set(audit.network, networkHistory);

    for (const item of audit.transactionHistory?.transactions || []) {
      const key = stableId([audit.network, item.txid]);
      const existing = transactionMap.get(key);
      if (existing) {
        if (existing.addresses.has(audit.address)) continue;
        existing.addresses.add(audit.address);
        if (existing.amountKnown && item.netAmountSats !== null) {
          existing.netAmount += BigInt(item.netAmountSats);
        } else {
          existing.amountKnown = false;
        }
        if (item.confirmationStatus === 'CONFIRMED') {
          existing.observation.confirmationStatus = 'CONFIRMED';
          const knownConfirmationCounts = [existing.observation.confirmations, item.confirmations]
            .filter((count): count is number => count !== null);
          existing.observation.confirmations = knownConfirmationCounts.length
            ? Math.min(...knownConfirmationCounts) : null;
          existing.observation.blockHeight = item.blockHeight;
          existing.observation.blockHash = item.blockHash;
          existing.observation.blockTime = item.blockTime;
        }
        if (item.observedAt > existing.observation.observedAt) existing.observation.observedAt = item.observedAt;
        continue;
      }

      const observation: UnifiedBitcoinTransactionObservation = {
        id: stableId(['bitcoin-transaction', audit.network, item.txid]),
        source: 'ONCHAIN_RPC', network: 'Bitcoin ' + audit.network, symbol: 'BTC',
        txid: item.txid, confirmationStatus: item.confirmationStatus,
        confirmations: item.confirmations, blockHeight: item.blockHeight,
        blockHash: item.blockHash, blockTime: item.blockTime, observedAt: item.observedAt,
        direction: item.direction
      };
      transactionMap.set(key, {
        observation, addresses: new Set([audit.address]),
        amountKnown: item.netAmountSats !== null,
        netAmount: BigInt(item.netAmountSats ?? 0)
      });
    }
  }

  const transactionObservations = [...transactionMap.values()].map(({ observation, amountKnown, netAmount }) => {
    const netAmountSats = amountKnown && netAmount <= BigInt(Number.MAX_SAFE_INTEGER) && netAmount >= BigInt(Number.MIN_SAFE_INTEGER)
      ? Number(netAmount) : null;
    return {
      ...observation,
      direction: netAmountSats === null ? 'UNKNOWN' as const
        : netAmountSats > 0 ? 'INCOMING' as const
          : netAmountSats < 0 ? 'OUTGOING' as const : 'SELF_OR_NO_NET_CHANGE' as const
    };
  });

  const transactionHistory: UnifiedTransactionHistorySummary[] = [...historyByNetwork.entries()].map(([network, summary]) => {
    const statuses = summary.statuses;
    const status: UnifiedTransactionHistoryStatus = statuses.length > 0 && statuses.every((value) => value === 'COMPLETE')
      ? 'COMPLETE'
      : statuses.length > 0 && statuses.every((value) => value === 'UNAVAILABLE')
        ? 'UNAVAILABLE' : 'PARTIAL';
    return {
      network: 'Bitcoin ' + network, source: 'mempool.space Esplora', status,
      observationCount: transactionObservations.filter((item) => item.network === 'Bitcoin ' + network).length,
      errors: [...summary.errors]
    };
  });

  return {
    generatedAt, observations, networks,
    sourceCounts: {
      INTERNAL_LEDGER: observations.filter((item) => item.source === 'INTERNAL_LEDGER').length,
      ONCHAIN_RPC: observations.filter((item) => item.source === 'ONCHAIN_RPC').length,
      IMPORTED_REGISTRY: observations.filter((item) => item.source === 'IMPORTED_REGISTRY').length,
      PROVIDER_API: observations.filter((item) => item.source === 'PROVIDER_API').length
    },
    valuation: { status: 'UNAVAILABLE', currency: 'USD', total: null },
    ownership: 'NOT_ASSERTED',
    spendability: 'NOT_ASSERTED', transactionObservations, transactionHistory
  };
}

/** Imported amounts remain historical and carry no ownership, price or spendability claim. */
export function includeImportedAssetRecords(snapshot: UnifiedAssetSnapshot, rows: Array<Record<string, unknown>>) {
  const imported = new Map<string, UnifiedAssetObservation>();
  const conflicting = new Set<string>();
  for (const row of rows) {
    const address = String(row.walletAddress || '').trim();
    const contract = String(row.contractAddress || '').trim();
    const network = String(row.chain || '').trim();
    const chainId = Number(row.chainId);
    const amount = String(row.balance ?? '').trim();
    const observedAt = String(row.updatedAt || '').trim();
    const symbol = String(row.symbol || '').trim().slice(0, 40);
    if (!/^0x[0-9a-f]{40}$/i.test(address) || !/^0x[0-9a-f]{40}$/i.test(contract) ||
        !network || !symbol || !/^\d+(\.\d+)?$/.test(amount) || !Number.isFinite(Date.parse(observedAt))) continue;
    const hasChainId = Number.isSafeInteger(chainId) && chainId > 0;
    const id = stableId(['imported-asset', hasChainId ? chainId : network, address, contract]);
    const previous = imported.get(id);
    if (previous && previous.amount !== amount) conflicting.add(id);
    if (previous && Date.parse(previous.observedAt) >= Date.parse(observedAt)) continue;
    const decimals = Number(row.decimals);
    imported.set(id, {
      id, source: 'IMPORTED_REGISTRY', network, chainId: hasChainId ? chainId : null,
      walletRecordId: null, address, symbol, contractAddress: contract,
      decimals: Number.isInteger(decimals) && decimals >= 0 && decimals <= 255 ? decimals : null,
      amount, observedAt, blockNumber: null, blockHash: null, evidence: 'HISTORICAL_IMPORT',
      addressEvidence: 'IMPORTED_REGISTRY_UNVERIFIED', spendability: 'NOT_ASSERTED',
      confirmationStatus: 'NOT_APPLICABLE',
      confirmationDetails: hasChainId ? 'Historical import; current balance unverified' : 'Historical import with an unresolved chain ID'
    });
  }

  const liveKeys = new Set(snapshot.observations.filter((item) => item.source === 'ONCHAIN_RPC' && item.chainId && item.contractAddress)
    .map((item) => stableId(['imported-asset', item.chainId, item.address, item.contractAddress])));
  const historical = [...imported.values()].filter((item) => !liveKeys.has(item.id));
  for (const item of historical) {
    if (conflicting.has(item.id)) item.confirmationDetails += '; source rows disagree on amount';
  }
  return {
    ...snapshot,
    observations: [...snapshot.observations, ...historical],
    sourceCounts: { ...snapshot.sourceCounts, IMPORTED_REGISTRY: snapshot.sourceCounts.IMPORTED_REGISTRY + historical.length },
    historicalInventory: { inputRecords: rows.length, distinctCandidates: imported.size, unresolvedConflicts: conflicting.size }
  };
}
