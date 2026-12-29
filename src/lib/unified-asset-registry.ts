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
import { publicWatchAddressIdentity } from './public-watch-address-identity';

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
  providerAccountRef?: string;
  availableAmount?: string;
  heldAmount?: string;
  creditAmount?: string;
  creditUsedAmount?: string;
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

type ValuationObservation = { source?: unknown; addressEvidence?: unknown; walletRecordId?: unknown; amount?: unknown; priceUsd?: unknown };
const isWatchId = (id: unknown): boolean => typeof id === 'string' && /^watch-/i.test(id.trim());

/** An authenticated wallet record is not proof of ownership; public watch records are never included in this subtotal. */
export function isAuthenticatedOnChainObservation(item: ValuationObservation): boolean {
  return Boolean(item && item.source === 'ONCHAIN_RPC' && typeof item.walletRecordId === 'string' &&
    item.walletRecordId.trim() && !isWatchId(item.walletRecordId) &&
    (item.addressEvidence === 'AUTHENTICATED_USER_WALLET_RECORD' || item.addressEvidence === 'USER_WALLET_AND_IMPORTED_REGISTRY'));
}

/** Also remove legacy cached watch quotes: clients may calculate their own displayed subtotal. */
export function excludeUnverifiedOnChainPrices<T extends ValuationObservation>(observations: readonly T[]) {
  return observations.map(item => item?.source === 'ONCHAIN_RPC' && !isAuthenticatedOnChainObservation(item)
    ? { ...item, priceUsd: null, priceSource: null, priceObservedAt: null } : item);
}

/** The fresh API, cached API, and encrypted snapshot worker use the same evidence-aware calculation. */
export function summarizeOnChainValuation(observations: readonly ValuationObservation[]) {
  const eligible = observations.filter(isAuthenticatedOnChainObservation);
  const priced = eligible.flatMap(item => {
    const amount = typeof item.amount === 'number' || (typeof item.amount === 'string' && /^\d+(?:\.\d+)?$/.test(item.amount))
      ? Number(item.amount) : NaN;
    const price = typeof item.priceUsd === 'number' ? item.priceUsd : NaN;
    return Number.isFinite(amount) && amount >= 0 && Number.isFinite(price) && price > 0 && Number.isFinite(amount * price)
      ? [amount * price] : [];
  });
  const sum = priced.reduce((acc, value) => acc + value, 0);
  const total = eligible.length > 0 && priced.length === eligible.length && Number.isFinite(sum) ? sum : null;
  const status: 'PARTIAL' | 'UNAVAILABLE' | 'LIVE' = total === null ? (eligible.length ? 'PARTIAL' : 'UNAVAILABLE') : 'LIVE';
  return {
    status,
    currency: 'USD' as const, total, scope: 'ONCHAIN_RPC_ONLY' as const,
    pricedAssetsCount: priced.length, unpricedAssetsCount: eligible.length - priced.length,
    excludesInternalLedger: true, excludesPublicWatchAddresses: true,
    excludedUnverifiedAddressAssetsCount: observations.filter(item => item?.source === 'IMPORTED_REGISTRY' ||
      (item?.source === 'ONCHAIN_RPC' && !isAuthenticatedOnChainObservation(item))).length
  };
}

/** Build a unified inventory without conflating internal ledger entries with chain balances. */
export function buildUnifiedAssetSnapshot(
  ledgerWallets: Array<Record<string, unknown>>,
  scans: EvmChainScanResult[],
  bitcoinAudits: Array<{ walletRecordId: string; audit: BitcoinUtxoAuditResult }> = [],
  solanaScans: SolanaWalletScan[] = [],
  providerBalances: Array<{ provider: string; profileType: string; currency: string; amount: number | string; available?: string; hold?: string; credit?: string; creditUsed?: string; providerAccountRef?: string; observedAt?: string }> = [],
  generatedAt = new Date().toISOString()
): UnifiedAssetSnapshot {
  const observations: UnifiedAssetObservation[] = [];
  const seen = new Set<string>();
  const watchOnlyWalletIds = new Set(ledgerWallets
    .filter((wallet) => isWatchId(wallet.id) || String(wallet.assetSymbol ?? wallet.asset_symbol ?? '').trim().toUpperCase().startsWith('WATCH_'))
    .map((wallet) => String(wallet.id ?? '').trim())
    .filter(Boolean));
  const recordsById = new Map<string, Array<Record<string, unknown>>>();
  for (const row of ledgerWallets) {
    const id = String(row.id ?? '').trim();
    if (id) recordsById.set(id, [...(recordsById.get(id) || []), row]);
  }
  const addressEvidenceForWallet = (walletRecordId: string, chain: 'ethereum' | 'bitcoin' | 'solana', address: string): string => {
    if (!walletRecordId || isWatchId(walletRecordId) || watchOnlyWalletIds.has(walletRecordId)) return 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED';
    const rows = recordsById.get(walletRecordId);
    const field = chain === 'ethereum' ? 'publicAddressEthereum' : chain === 'bitcoin' ? 'publicAddressBitcoin' : 'publicAddressSolana';
    const legacyField = 'public_address_' + chain;
    const identity = publicWatchAddressIdentity(chain, address);
    // Exact chain/address match and non-watch record are both required. A scan
    // with no corresponding original record cannot promote a public observation.
    return identity && rows?.length && rows.every(row =>
      publicWatchAddressIdentity(chain, String(row[field] || row[legacyField] || '')) === identity)
      ? 'AUTHENTICATED_USER_WALLET_RECORD' : 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED';
  };
  const chainObservationIndex = new Map<string, number>();
  const observationRank = (row: UnifiedAssetObservation) =>
    isAuthenticatedOnChainObservation(row) ? 2 : row.source === 'ONCHAIN_RPC' ? 1 : 0;
  function addChainObservation(row: UnifiedAssetObservation) {
    const priorIndex = chainObservationIndex.get(row.id);
    if (priorIndex === undefined) {
      seen.add(row.id);
      chainObservationIndex.set(row.id, observations.length);
      observations.push(row);
      return;
    }
    const prior = observations[priorIndex];
    const rank = observationRank(row);
    const priorRank = observationRank(prior);
    // Do not let an earlier watch row hide the successfully scanned original,
    // nor replace an original with a later watch row. Equal provenance uses a
    // deterministic record ID tie-breaker; no observation becomes spendable.
    if (rank > priorRank || (rank === priorRank && String(row.walletRecordId) < String(prior.walletRecordId))) {
      observations[priorIndex] = row;
    }
  }

  for (const wallet of ledgerWallets) {
    const symbol = String(wallet.assetSymbol ?? wallet.asset_symbol ?? '').trim().toUpperCase();
    if (isWatchId(wallet.id) || symbol.startsWith('WATCH_')) continue; // Watch targets are not financial ledger assets.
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
      const isImported = item.addressEvidence === 'IMPORTED_REGISTRY_UNVERIFIED';
      const claimsOriginal = item.addressEvidence === 'AUTHENTICATED_USER_WALLET_RECORD' || item.addressEvidence === 'USER_WALLET_AND_IMPORTED_REGISTRY';
      const matchesOriginal = addressEvidenceForWallet(item.addressId, 'ethereum', item.address) === 'AUTHENTICATED_USER_WALLET_RECORD';
      addChainObservation({
        id, source: isImported ? 'IMPORTED_REGISTRY' : 'ONCHAIN_RPC',
        network: item.chainName, chainId: item.chainId,
        walletRecordId: item.addressId, address: item.address, symbol: item.asset,
        contractAddress: item.contractAddress, decimals: item.decimals,
        amount: item.formattedAmount, observedAt: item.providerObservedAt,
        blockNumber: item.blockNumber, blockHash: item.blockHash,
        evidence: item.evidence, addressEvidence: isImported || (claimsOriginal && matchesOriginal)
          ? item.addressEvidence : 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED',
        spendability: 'NOT_ASSERTED'
      });
    }
  }

  for (const { walletRecordId, audit } of bitcoinAudits) {
    if (audit.status === 'UNVERIFIED' || audit.confirmedBalanceSats === null) continue;
    const id = ['bitcoin', audit.network.toLowerCase(), publicWatchAddressIdentity('bitcoin', audit.address)].join(':');
    addChainObservation({
      id, source: 'ONCHAIN_RPC', network: 'Bitcoin ' + audit.network, chainId: null,
      walletRecordId, address: audit.address, symbol: 'BTC', contractAddress: null, decimals: 8,
      amount: (audit.confirmedBalanceSats / 100_000_000).toFixed(8), observedAt: audit.checkedAt,
      blockNumber: audit.tipHeight, blockHash: audit.tipHash,
      evidence: 'MEMPOOL_ESPLORA_CONFIRMED_UTXO_AUDIT:' + audit.status,
      addressEvidence: addressEvidenceForWallet(walletRecordId, 'bitcoin', audit.address), spendability: 'NOT_ASSERTED'
    });
  }

  for (const scan of solanaScans) {
    for (const item of scan.observations) {
      const id = ['solana', publicWatchAddressIdentity('solana', item.address), item.mint ? publicWatchAddressIdentity('solana', item.mint) : 'native'].join(':');
      addChainObservation({
        id, source: 'ONCHAIN_RPC', network: item.network, chainId: null,
        walletRecordId: scan.addressId, address: item.address, symbol: item.asset,
        contractAddress: item.mint, decimals: item.decimals,
        amount: item.formattedAmount, observedAt: item.observedAt,
        blockNumber: item.slot, blockHash: null, evidence: item.evidence,
        addressEvidence: addressEvidenceForWallet(scan.addressId, 'solana', item.address), spendability: 'NOT_ASSERTED'
      });
    }
  }

  for (const balance of providerBalances) {
    const currency = String(balance.currency || '').trim().toUpperCase();
    const amount = String(balance.amount);
    const available = balance.available === undefined ? undefined : String(balance.available);
    const hold = balance.hold === undefined ? undefined : String(balance.hold);
    const credit = balance.credit === undefined ? undefined : String(balance.credit);
    const creditUsed = balance.creditUsed === undefined ? undefined : String(balance.creditUsed);
    if (!currency || !/^[A-Z0-9]{2,12}$/.test(currency) || !/^\d+(?:\.\d+)?$/.test(amount) || amount.length > 80 ||
      (available !== undefined && !/^-?\d+(?:\.\d+)?$/.test(available)) || (hold !== undefined && !/^\d+(?:\.\d+)?$/.test(hold)) ||
      (credit !== undefined && !/^\d+(?:\.\d+)?$/.test(credit)) || (creditUsed !== undefined && !/^\d+(?:\.\d+)?$/.test(creditUsed))) continue;
    const id = stableId(['provider', balance.provider, balance.profileType, currency, balance.providerAccountRef || 'default']);
    if (seen.has(id)) continue;
    seen.add(id);
    observations.push({
      id, source: 'PROVIDER_API', network: String(balance.provider) + ' ' + String(balance.profileType),
      chainId: null, walletRecordId: null, address: null, symbol: currency,
      contractAddress: null, decimals: null, amount,
      observedAt: balance.observedAt || generatedAt, blockNumber: null, blockHash: null,
      evidence: String(balance.provider).toUpperCase() + '_LIVE_BALANCE_API',
      addressEvidence: 'AUTHENTICATED_PROVIDER_CONNECTION', spendability: 'NOT_ASSERTED',
      ...(balance.providerAccountRef ? { providerAccountRef: balance.providerAccountRef } : {}),
      ...(available !== undefined ? { availableAmount: available } : {}),
      ...(hold !== undefined ? { heldAmount: hold } : {}),
      ...(credit !== undefined ? { creditAmount: credit } : {}),
      ...(creditUsed !== undefined ? { creditUsedAmount: creditUsed } : {})
    });
  }

  const networks: UnifiedAssetSnapshot['networks'] = scans.map((scan) => ({
    network: scan.chainName, status: scan.status,
    observationCount: scan.observations.length, errors: scan.errors.length
  }));

  networks.push(...solanaScans.map((scan) => ({ network: 'Solana', status: scan.status as any, observationCount: scan.observations.length, errors: scan.errors.length })));
  networks.push(...bitcoinAudits.map(({ audit }) => ({ network: 'Bitcoin ' + audit.network, status: audit.status as any, observationCount: audit.confirmedUtxoCount, errors: audit.errors.length })));
  networks.push(...[...new Set(providerBalances.map((balance) => String(balance.provider) + ' ' + String(balance.profileType)))].map((network) => ({ network, status: 'SUCCESS' as any, observationCount: providerBalances.filter((balance) => String(balance.provider) + ' ' + String(balance.profileType) === network).length, errors: 0 })));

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
