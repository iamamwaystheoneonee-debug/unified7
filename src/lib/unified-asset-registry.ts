/**
 * UNIFIED7 read-only asset observation registry.
 *
 * Ledger rows and on-chain observations are intentionally kept as separate
 * sources. This module never adds them together, asserts ownership, or asserts
 * that an observed balance is spendable.
 */
import type { EvmChainScanResult } from './multi-chain-watch-sync';
import type { BitcoinUtxoAuditResult } from './bitcoin-utxo-audit';
import type { SolanaWalletScan } from './solana-wallet-scan';
import type { UserWalletAddressEvidence } from './wallet-address-evidence';

export type AssetSource = 'INTERNAL_LEDGER' | 'ONCHAIN_RPC' | 'IMPORTED_REGISTRY' | 'PROVIDER_API';
export type AssetSpendability = 'NOT_ASSERTED';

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
}

export interface UnifiedAssetSnapshot {
  generatedAt: string;
  observations: UnifiedAssetObservation[];
  networks: Array<{ network: string; status: string; observationCount: number; errors: number }>;
  sourceCounts: Record<AssetSource, number>;
  valuation: { status: 'UNAVAILABLE'; currency: 'USD'; total: null };
  ownership: 'NOT_ASSERTED';
  spendability: 'NOT_ASSERTED';
}

function stableId(parts: Array<string | number | null>): string {
  return parts.map((part) => String(part ?? '')).join(':').toLowerCase();
}

export interface OnChainValuationSummary {
  status: 'LIVE' | 'PARTIAL' | 'UNAVAILABLE';
  currency: 'USD';
  total: number | null;
  scope: 'ONCHAIN_RPC_ONLY';
  pricedAssetsCount: number;
  unpricedAssetsCount: number;
  excludesInternalLedger: true;
}

/** Only user-associated wallet records can enter on-chain valuation. Public watch and imported candidates remain display-only. */
function isWatchOnlyAddressEvidence(evidence: string): boolean {
  return [
    'UNVERIFIED_PUBLIC_WATCH_ADDRESS',
    'UNVERIFIED_WATCH_AND_IMPORTED_REGISTRY',
    'LEGACY_UNVERIFIED',
    'USER_WALLET_AND_IMPORTED_REGISTRY'
  ].includes(evidence);
}

function isUserBoundAddressEvidence(evidence: string): boolean {
  return evidence === 'AUTHENTICATED_USER_WALLET_RECORD' ||
    evidence === 'AUTHENTICATED_USER_WALLET_AND_IMPORTED_REGISTRY';
}

function mergeAddressEvidence(existing: string, incoming: string): string {
  if (isWatchOnlyAddressEvidence(existing) || isWatchOnlyAddressEvidence(incoming)) {
    return 'UNVERIFIED_PUBLIC_WATCH_ADDRESS';
  }
  const hasUserRecord = isUserBoundAddressEvidence(existing) || isUserBoundAddressEvidence(incoming);
  const hasImportedRecord = existing === 'IMPORTED_REGISTRY_UNVERIFIED' ||
    incoming === 'IMPORTED_REGISTRY_UNVERIFIED' ||
    existing === 'AUTHENTICATED_USER_WALLET_AND_IMPORTED_REGISTRY' ||
    incoming === 'AUTHENTICATED_USER_WALLET_AND_IMPORTED_REGISTRY';
  if (hasUserRecord && hasImportedRecord) return 'AUTHENTICATED_USER_WALLET_AND_IMPORTED_REGISTRY';
  if (hasUserRecord) return 'AUTHENTICATED_USER_WALLET_RECORD';
  if (hasImportedRecord) return 'IMPORTED_REGISTRY_UNVERIFIED';
  return incoming || existing || 'LEGACY_UNVERIFIED';
}

export function isOnChainObservationValuationEligible(
  item: Pick<UnifiedAssetObservation, 'source' | 'addressEvidence'> & { evidence?: string }
): boolean {
  if (item.source !== 'ONCHAIN_RPC' || String(item.evidence || '').endsWith(':DISCREPANCY')) return false;
  return item.addressEvidence === 'AUTHENTICATED_USER_WALLET_RECORD' ||
    item.addressEvidence === 'AUTHENTICATED_USER_WALLET_AND_IMPORTED_REGISTRY';
}

export function buildOnChainValuation(observations: Array<Pick<UnifiedAssetObservation, 'source' | 'addressEvidence' | 'amount'> & { evidence?: string; priceUsd?: unknown }>): OnChainValuationSummary {
  const eligible = observations.filter((item) => isOnChainObservationValuationEligible(item));
  const priced = eligible.filter((item) =>
    item.priceUsd !== null && item.priceUsd !== undefined &&
    Number.isFinite(Number(item.priceUsd)) && Number.isFinite(Number(item.amount))
  );
  const complete = eligible.length > 0 && priced.length === eligible.length;
  return {
    status: complete ? 'LIVE' : eligible.length ? 'PARTIAL' : 'UNAVAILABLE',
    currency: 'USD',
    total: complete ? eligible.reduce((sum, item) => sum + Number(item.amount) * Number(item.priceUsd), 0) : null,
    scope: 'ONCHAIN_RPC_ONLY',
    pricedAssetsCount: priced.length,
    unpricedAssetsCount: eligible.length - priced.length,
    excludesInternalLedger: true
  };
}

/**
 * Older snapshots were written before watch-only evidence was preserved. Fail
 * closed for watch-record IDs and the ambiguous legacy merged-evidence label;
 * a fresh evidence-versioned scan restores eligible valuation when appropriate.
 */
export function sanitizeCachedAssetSnapshot(snapshot: Record<string, any>): Record<string, any> {
  const evidenceVersion = Number(snapshot?.addressEvidenceSchemaVersion || 0);
  const observations = Array.isArray(snapshot?.observations)
    ? snapshot.observations.map((item: Record<string, any>) => {
        const walletRecordId = String(item?.walletRecordId || '');
        if (walletRecordId.startsWith('watch-')) {
          return { ...item, addressEvidence: 'UNVERIFIED_PUBLIC_WATCH_ADDRESS' };
        }
        if (evidenceVersion !== 2 && item?.addressEvidence === 'USER_WALLET_AND_IMPORTED_REGISTRY') {
          return { ...item, addressEvidence: 'LEGACY_UNVERIFIED' };
        }
        return item;
      })
    : [];
  return { ...snapshot, observations, valuation: buildOnChainValuation(observations) };
}

/** Build a unified inventory without conflating internal ledger entries with chain balances. */
export function buildUnifiedAssetSnapshot(
  ledgerWallets: Array<Record<string, unknown>>,
  scans: EvmChainScanResult[],
  bitcoinAudits: Array<{ walletRecordId: string; audit: BitcoinUtxoAuditResult; addressEvidence?: UserWalletAddressEvidence }> = [],
  solanaScans: SolanaWalletScan[] = [],
  providerBalances: Array<{ provider: string; profileType: string; currency: string; amount: number; providerAccountRef?: string; observedAt?: string }> = [],
  generatedAt = new Date().toISOString()
): UnifiedAssetSnapshot {
  const observations: UnifiedAssetObservation[] = [];
  const seen = new Set<string>();
  const onChainObservationIndexes = new Map<string, number>();
  const addOnChainObservation = (observation: UnifiedAssetObservation) => {
    const existingIndex = onChainObservationIndexes.get(observation.id);
    if (existingIndex === undefined) {
      onChainObservationIndexes.set(observation.id, observations.length);
      observations.push(observation);
      return;
    }
    const existing = observations[existingIndex];
    const addressEvidence = mergeAddressEvidence(existing.addressEvidence, observation.addressEvidence);
    const hasWatchRecord = existing.walletRecordId?.startsWith('watch-') || observation.walletRecordId?.startsWith('watch-');
    const walletRecordId = hasWatchRecord
      ? (existing.walletRecordId?.startsWith('watch-') ? existing.walletRecordId : observation.walletRecordId)
      : (isUserBoundAddressEvidence(observation.addressEvidence) && !isUserBoundAddressEvidence(existing.addressEvidence)
        ? observation.walletRecordId : existing.walletRecordId);
    const discrepancy = existing.evidence.endsWith(':DISCREPANCY') || observation.evidence.endsWith(':DISCREPANCY');
    observations[existingIndex] = {
      ...existing,
      source: existing.source === 'ONCHAIN_RPC' || observation.source === 'ONCHAIN_RPC' ? 'ONCHAIN_RPC' : existing.source,
      walletRecordId,
      addressEvidence,
      evidence: discrepancy ? 'MEMPOOL_ESPLORA_CONFIRMED_UTXO_AUDIT:DISCREPANCY' : existing.evidence
    };
  };

  for (const wallet of ledgerWallets) {
    const symbol = String(wallet.assetSymbol ?? wallet.asset_symbol ?? '').trim().toUpperCase();
    const amount = String(wallet.balance ?? '0');
    const walletRecordId = String(wallet.id ?? '');
    if (!symbol || !walletRecordId || !/^-?\d+(\.\d+)?$/.test(amount)) continue;
    const id = stableId(['ledger', walletRecordId, symbol]);
    if (seen.has(id)) continue;
    seen.add(id);
    observations.push({
      id, source: 'INTERNAL_LEDGER', network: 'Internal ledger', chainId: null,
      walletRecordId, address: null, symbol, contractAddress: null, decimals: null,
      amount, observedAt: generatedAt, blockNumber: null, blockHash: null,
      evidence: 'INTERNAL_LEDGER_RECORD', addressEvidence: 'NOT_APPLICABLE',
      spendability: 'NOT_ASSERTED'
    });
  }

  for (const scan of scans) {
    for (const item of scan.observations) {
      const id = stableId(['chain', item.chainId, item.address.toLowerCase(), item.contractAddress || 'native']);
      addOnChainObservation({
        id,
        source: item.addressEvidence === 'IMPORTED_REGISTRY_UNVERIFIED' ? 'IMPORTED_REGISTRY' : 'ONCHAIN_RPC',
        network: item.chainName, chainId: item.chainId,
        walletRecordId: item.addressId, address: item.address, symbol: item.asset,
        contractAddress: item.contractAddress, decimals: item.decimals,
        amount: item.formattedAmount, observedAt: item.providerObservedAt,
        blockNumber: item.blockNumber, blockHash: item.blockHash,
        evidence: item.evidence, addressEvidence: item.addressEvidence,
        spendability: 'NOT_ASSERTED'
      });
    }
  }

  for (const { walletRecordId, audit, addressEvidence } of bitcoinAudits) {
    if (audit.status === 'UNVERIFIED' || audit.confirmedBalanceSats === null) continue;
    const id = stableId(['bitcoin', audit.network, audit.address.toLowerCase()]);
    addOnChainObservation({
      id, source: 'ONCHAIN_RPC', network: 'Bitcoin ' + audit.network, chainId: null,
      walletRecordId, address: audit.address, symbol: 'BTC', contractAddress: null, decimals: 8,
      amount: (audit.confirmedBalanceSats / 100_000_000).toFixed(8), observedAt: audit.checkedAt,
      blockNumber: audit.tipHeight, blockHash: audit.tipHash,
      evidence: 'MEMPOOL_ESPLORA_CONFIRMED_UTXO_AUDIT:' + audit.status,
      addressEvidence: addressEvidence || 'UNVERIFIED_PUBLIC_WATCH_ADDRESS', spendability: 'NOT_ASSERTED'
    });
  }

  for (const scan of solanaScans) {
    for (const item of scan.observations) {
      const id = stableId(['solana', item.network, item.address.toLowerCase(), item.mint || 'native']);
      addOnChainObservation({
        id, source: 'ONCHAIN_RPC', network: item.network, chainId: null,
        walletRecordId: item.addressId, address: item.address, symbol: item.asset,
        contractAddress: item.mint, decimals: item.decimals,
        amount: item.formattedAmount, observedAt: item.observedAt,
        blockNumber: item.slot, blockHash: null, evidence: item.evidence,
        addressEvidence: item.addressEvidence, spendability: 'NOT_ASSERTED'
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
      addressEvidence: 'AUTHENTICATED_PROVIDER_CONNECTION', spendability: 'NOT_ASSERTED'
    });
  }

  const networks = scans.map((scan) => ({
    network: scan.chainName, status: scan.status,
    observationCount: scan.observations.length, errors: scan.errors.length
  }));

  networks.push(...solanaScans.map((scan) => ({ network: 'Solana', status: scan.status, observationCount: scan.observations.length, errors: scan.errors.length })));
  networks.push(...bitcoinAudits.map(({ audit }) => ({ network: 'Bitcoin ' + audit.network, status: audit.status, observationCount: audit.confirmedUtxoCount, errors: audit.errors.length })));
  networks.push(...[...new Set(providerBalances.map((balance) => String(balance.provider) + ' ' + String(balance.profileType)))].map((network) => ({ network, status: 'LIVE_PROVIDER_RESPONSE', observationCount: providerBalances.filter((balance) => String(balance.provider) + ' ' + String(balance.profileType) === network).length, errors: 0 })));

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
    spendability: 'NOT_ASSERTED'
  };
}
