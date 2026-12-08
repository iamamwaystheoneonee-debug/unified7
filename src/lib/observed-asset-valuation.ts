import type { UnifiedAssetSnapshot } from './unified-asset-registry';
import { fetchObservedMarketPrice, marketPriceIdentity } from './observed-asset-pricing';

export async function valueObservedPortfolio(snapshot: UnifiedAssetSnapshot, apiKey?: string, request: typeof fetch = fetch, now = Date.now()) {
  const quotes = new Map<string, Awaited<ReturnType<typeof fetchObservedMarketPrice>>>();
  const seen = new Set<string>();
  const rows: Array<{id:string; usd:number; cad:number; usdPrice:number; cadPrice:number; pricedAt:string}> = [];
  const excluded: Array<{id:string; reason:string}> = [];
  let usd = 0, cad = 0;
  for (const asset of snapshot.observations) {
    if (seen.has(asset.id)) continue;
    seen.add(asset.id);
    const identity = marketPriceIdentity(asset);
    const observed = Date.parse(asset.observedAt);
    const amount = Number(asset.amount);
    if (!identity || !Number.isFinite(observed) || observed > now + 60000 || now - observed > 1800000 || !/^\d+(\.\d+)?$/.test(asset.amount) || !Number.isFinite(amount)) {
      excluded.push({id:asset.id,reason:'UNSUPPORTED_OR_STALE_OBSERVATION'}); continue;
    }
    if (amount === 0) continue;
    const key = identity.path + ':' + identity.key;
    if (!quotes.has(key)) quotes.set(key, await fetchObservedMarketPrice(asset, apiKey, request, now));
    const quote = quotes.get(key);
    if (!quote || !Number.isFinite(amount * quote.usd) || !Number.isFinite(amount * quote.cad) || !Number.isFinite(usd + amount * quote.usd) || !Number.isFinite(cad + amount * quote.cad)) {
      excluded.push({id:asset.id,reason:'PRICE_UNAVAILABLE'}); continue;
    }
    const valueUsd = amount * quote.usd, valueCad = amount * quote.cad;
    usd += valueUsd; cad += valueCad;
    rows.push({id:asset.id,usd:valueUsd,cad:valueCad,usdPrice:quote.usd,cadPrice:quote.cad,pricedAt:quote.pricedAt});
  }
  return {status:rows.length ? 'PARTIAL' as const : 'UNAVAILABLE' as const,
    totalUsd:rows.length ? usd : null,totalCad:rows.length ? cad : null,
    rows,excluded,ownership:'NOT_ASSERTED' as const,spendability:'NOT_ASSERTED' as const,
    scope:'PRICED_ONCHAIN_OBSERVATIONS_ONLY' as const};
}
