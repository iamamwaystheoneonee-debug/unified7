/** Presentation-only provider subtotals. Never use these values to authorize execution. */
const EXCHANGES = ['Coinbase', 'Kraken'] as const;
const LIVE = 'LIVE_PROVIDER_RESPONSE';
const MAX_AGE_MS = 120_000;
const finiteAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER;

function amount(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  const parsed = Number(value);
  return finiteAmount(parsed) ? parsed : null;
}

function sum(values: Array<number | null>): number | null {
  if (values.some(value => value === null)) return null;
  const total = values.reduce<number>((acc, value) => acc + (value ?? 0), 0);
  return finiteAmount(total) ? total : null;
}

/** A browser cache is not evidence of a current Wise account response. */
export function verifiedWiseUsd(response: any, now = Date.now()): number | null {
  if (response?.success !== true || response?.status !== LIVE || response?.source !== 'wise_live_api' || !finiteAmount(response?.usdBalance)) return null;
  const age = now - Date.parse(String(response.fetchedAt || response.generatedAt || ''));
  return Number.isFinite(age) && age >= 0 && age <= MAX_AGE_MS ? response.usdBalance : null;
}

export function summarizeVerifiedBalances(snapshot: any, wiseUsd: number | null) {
  const cashSources: string[] = [];
  const brokerageSources: string[] = [];
  const cashValues: Array<number | null> = [];
  const brokerageValues: Array<number | null> = [];
  const brokerageAssetIds = new Set<string>();
  if (snapshot?.success === true && snapshot?.scope === 'READ_ONLY_MULTI_SOURCE_ASSET_INVENTORY' && Array.isArray(snapshot.observations)) {
    for (const provider of EXCHANGES) {
      if (snapshot.providerStatuses?.[provider.toLowerCase()] !== LIVE) continue;
      const rows = snapshot.observations.filter((row: any) => row?.source === 'PROVIDER_API' && String(row.network).toLowerCase().startsWith(provider.toLowerCase() + ' '));
      const eligible = rows.every((row: any) => row.evidence === `${provider.toUpperCase()}_LIVE_BALANCE_API` && row.addressEvidence === 'AUTHENTICATED_PROVIDER_CONNECTION');
      if (!eligible) continue;
      cashSources.push(provider);
      brokerageSources.push(provider);
      const cash = rows.filter((row: any) => row.symbol === 'USD');
      const other = rows.filter((row: any) => row.symbol !== 'USD');
      cashValues.push(sum(cash.map((row: any) => amount(row.amount))));
      brokerageValues.push(sum(other.map((row: any) => {
        const value = amount(row.amount);
        if (value === null) return null;
        if (value === 0) return 0;
        brokerageAssetIds.add(`${provider}:${row.symbol}`);
        const price = row.priceUsd;
        return finiteAmount(price) && price > 0 && row.priceSource === 'CoinGecko' && finiteAmount(value * price) ? value * price : null;
      })));
    }
  }
  if (finiteAmount(wiseUsd)) { cashSources.push('Wise'); cashValues.push(wiseUsd); }
  return {
    // The source-separated inventory explicitly says total ownership/valuation is NOT_ASSERTED.
    // A partial provider subtotal or public-chain scan can never establish total personal net worth.
    netWorthUsd: null as number | null,
    cashUsd: cashSources.length ? sum(cashValues) : null,
    brokerageUsd: brokerageSources.length ? sum(brokerageValues) : null,
    cashSources, brokerageSources, brokerageAssetCount: brokerageAssetIds.size
  };
}

export type ProviderRequestScope = { authenticated: boolean; email: string };
/** A current authenticated owner scope is required; optional auth headers must not change mid-read. */
export function isCurrentProviderRequest(start: ProviderRequestScope, current: ProviderRequestScope, initialAuthorization?: string, currentAuthorization?: string): boolean {
  return start === current && start.authenticated && Boolean(start.email.trim()) && initialAuthorization === currentAuthorization;
}
