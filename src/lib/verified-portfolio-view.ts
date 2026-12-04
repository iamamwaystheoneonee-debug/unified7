import { isValuationEligibleObservation } from './unified-asset-registry.js';

export interface VerifiedPortfolioView {
  status: 'LIVE' | 'PARTIAL' | 'STALE' | 'UNAVAILABLE';
  isFresh: boolean;
  onChainObservations: any[];
  eligibleOnChainObservations: any[];
  providerBalances: any[];
  onChainTotalUsd: number | null;
  providerTotalUsd: number;
  totalUsd: number | null;
}

function isFreshTimestamp(value: unknown, nowMs: number, maxAgeMs: number): boolean {
  const timestamp = Date.parse(String(value || ''));
  const age = nowMs - timestamp;
  return Number.isFinite(timestamp) && age >= 0 && age <= maxAgeMs;
}

/**
 * Build display totals only from a fresh, complete server valuation.
 * Imported addresses and internal-ledger rows remain visible only as observations,
 * never as owned or spendable assets.
 */
export function buildVerifiedPortfolioView(
  snapshot: any,
  nowMs = Date.now(),
  maxAgeMs = 120_000
): VerifiedPortfolioView {
  if (!snapshot || typeof snapshot !== 'object') {
    return {
      status: 'UNAVAILABLE', isFresh: false, onChainObservations: [],
      eligibleOnChainObservations: [], providerBalances: [],
      onChainTotalUsd: null, providerTotalUsd: 0, totalUsd: null
    };
  }

  const isFresh = isFreshTimestamp(snapshot.generatedAt, nowMs, maxAgeMs);
  const observations = Array.isArray(snapshot.observations) ? snapshot.observations : [];
  const onChainObservations = observations.filter((item: any) => item?.source === 'ONCHAIN_RPC');
  const eligibleOnChainObservations = onChainObservations.filter((item: any) =>
    isValuationEligibleObservation(item) &&
    Number(item.amount) > 0 &&
    isFreshTimestamp(item.observedAt, nowMs, maxAgeMs)
  );
  const providerBalances = observations.filter((item: any) =>
    item?.source === 'PROVIDER_API' &&
    item?.addressEvidence === 'AUTHENTICATED_PROVIDER_CONNECTION' &&
    String(item?.evidence || '').endsWith('_LIVE_BALANCE_API') &&
    Number(item?.amount) >= 0 &&
    isFreshTimestamp(item?.observedAt, nowMs, maxAgeMs)
  );

  const valuation = snapshot.valuation || {};
  const valuationTotal = Number(valuation.total);
  const allEligiblePriced = eligibleOnChainObservations.length > 0 &&
    eligibleOnChainObservations.every((item: any) =>
      Number.isFinite(Number(item.priceUsd)) && Number(item.priceUsd) > 0
    );
  const onChainComplete = isFresh &&
    valuation.status === 'LIVE' &&
    valuation.complete === true &&
    Number.isFinite(valuationTotal) &&
    valuationTotal >= 0 &&
    allEligiblePriced;

  const providerTotalUsd = isFresh
    ? providerBalances.reduce((sum: number, item: any) => {
        const amount = Number(item.amount);
        const currency = String(item.symbol || '').toUpperCase();
        const priceUsd = currency === 'USD' ? 1 : Number(item.priceUsd);
        return Number.isFinite(amount) && amount >= 0 && Number.isFinite(priceUsd) && priceUsd > 0
          ? sum + amount * priceUsd
          : sum;
      }, 0)
    : 0;

  const onChainTotalUsd = onChainComplete ? valuationTotal : null;
  const totalUsd = onChainTotalUsd === null ? null : onChainTotalUsd + providerTotalUsd;
  const status: VerifiedPortfolioView['status'] = !isFresh
    ? 'STALE'
    : onChainComplete
      ? 'LIVE'
      : (onChainObservations.length > 0 || providerBalances.length > 0)
        ? 'PARTIAL'
        : 'UNAVAILABLE';

  return {
    status,
    isFresh,
    onChainObservations,
    eligibleOnChainObservations,
    providerBalances,
    onChainTotalUsd,
    providerTotalUsd,
    totalUsd
  };
}
