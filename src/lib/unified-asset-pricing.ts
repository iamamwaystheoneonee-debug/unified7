/**
 * Server-side market price enrichment. Missing/stale/failed prices remain null.
 * No fallback or hard-coded reference rates are ever presented as live prices.
 */
import { isAuthenticatedOnChainObservation, type UnifiedAssetObservation } from './unified-asset-registry';

const PLATFORM_BY_NETWORK: Record<string, string> = {
  ethereum: 'ethereum',
  optimism: 'optimistic-ethereum',
  'arbitrum one': 'arbitrum-one',
  base: 'base',
  polygon: 'polygon-pos',
  'bnb smart chain': 'binance-smart-chain',
  'bitcoin mainnet': 'bitcoin',
  'solana mainnet-beta': 'solana'
};
const NATIVE_IDS: Record<string, string> = {
  'ethereum:eth': 'ethereum',
  'optimism:eth': 'ethereum',
  'arbitrum one:eth': 'ethereum',
  'base:eth': 'ethereum',
  'polygon:pol': 'matic-network',
  'bnb smart chain:bnb': 'binancecoin',
  'bnb smart chain:eth': 'binancecoin',
  'bitcoin mainnet:btc': 'bitcoin',
  'solana mainnet-beta:sol': 'solana'
};
export interface PricedObservation extends UnifiedAssetObservation {
  priceUsd: number | null;
  priceSource: string | null;
  priceObservedAt: string | null;
}
async function requestJson(url: string, apiKey: string): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (apiKey) headers['x-cg-demo-api-key'] = apiKey;
    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) throw new Error('MARKET_DATA_HTTP_' + response.status);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}
export async function enrichAssetPrices(observations: UnifiedAssetObservation[]): Promise<{
  observations: PricedObservation[];
  status: 'LIVE' | 'PARTIAL' | 'UNAVAILABLE';
  provider: 'CoinGecko' | null;
  observedAt: string | null;
}> {
  const prices = new Map<string, number>();
  const apiKey = String(process.env.COINGECKO_API_KEY || '').trim();
  let providerSucceeded = false;
  const observedAt = new Date().toISOString();
  const priceable = observations.filter(item => item.source !== 'ONCHAIN_RPC' || isAuthenticatedOnChainObservation(item));
  const nativeIds = [...new Set(priceable.map((item) =>
    NATIVE_IDS[(item.network + ':' + item.symbol).toLowerCase()]
  ).filter(Boolean))];
  if (nativeIds.length) {
    try {
      const url = 'https://api.coingecko.com/api/v3/simple/price?ids=' +
        encodeURIComponent(nativeIds.join(',')) + '&vs_currencies=usd';
      const payload = await requestJson(url, apiKey);
      for (const id of nativeIds) {
        const price = Number(payload?.[id]?.usd);
        if (Number.isFinite(price) && price > 0) prices.set('native:' + id, price);
      }
      providerSucceeded = true;
    } catch { /* report unavailable; never substitute a cached or hard-coded rate */ }
  }
  const groups = new Map<string, string[]>();
  for (const item of priceable) {
    if (!item.contractAddress) continue;
    const platform = PLATFORM_BY_NETWORK[item.network.toLowerCase()];
    if (!platform) continue;
    const list = groups.get(platform) || [];
    const address = platform === 'solana' ? item.contractAddress : item.contractAddress.toLowerCase();
    if (!list.includes(address)) list.push(address);
    groups.set(platform, list);
  }
  for (const [platform, addresses] of groups) {
    for (let offset = 0; offset < addresses.length; offset += 50) {
      const chunk = addresses.slice(offset, offset + 50);
      try {
        const url = 'https://api.coingecko.com/api/v3/simple/token_price/' + platform +
          '?contract_addresses=' + encodeURIComponent(chunk.join(',')) + '&vs_currencies=usd';
        const payload = await requestJson(url, apiKey);
        for (const address of chunk) {
          const price = Number(payload?.[address]?.usd);
          if (Number.isFinite(price) && price > 0) prices.set('token:' + platform + ':' + address, price);
        }
        providerSucceeded = true;
      } catch { /* partial price coverage is explicit below */ }
    }
  }
  const enriched = observations.map((item) => {
    const nativeId = NATIVE_IDS[(item.network + ':' + item.symbol).toLowerCase()];
    const platform = PLATFORM_BY_NETWORK[item.network.toLowerCase()];
    const price = item.source === 'ONCHAIN_RPC' && !isAuthenticatedOnChainObservation(item) ? null
      : item.contractAddress && platform
        ? prices.get('token:' + platform + ':' + (platform === 'solana' ? item.contractAddress : item.contractAddress.toLowerCase())) ?? null
        : nativeId ? prices.get('native:' + nativeId) ?? null : null;
    return {
      ...item, priceUsd: price,
      priceSource: price === null ? null : 'CoinGecko',
      priceObservedAt: price === null ? null : observedAt
    };
  });
  const pricedCount = enriched.filter((item) => item.priceUsd !== null).length;
  return {
    observations: enriched,
    status: pricedCount === 0 ? 'UNAVAILABLE' : pricedCount === enriched.length ? 'LIVE' : 'PARTIAL',
    provider: pricedCount ? 'CoinGecko' : null,
    observedAt: pricedCount ? observedAt : null
  };
}

/** Live common-asset ticker for legacy UI consumers; no fallback values are emitted. */
export async function fetchCommonMarketPrices(): Promise<Record<string, { USD: number }>> {
  const ids = ['ethereum', 'bitcoin', 'solana', 'binancecoin', 'matic-network', 'usd-coin', 'tether', 'dai'];
  const url = 'https://api.coingecko.com/api/v3/simple/price?ids=' +
    encodeURIComponent(ids.join(',')) + '&vs_currencies=usd';
  const payload = await requestJson(url, String(process.env.COINGECKO_API_KEY || '').trim());
  const map: Record<string, string> = {
    ETH: 'ethereum', BTC: 'bitcoin', SOL: 'solana', BNB: 'binancecoin',
    POL: 'matic-network', USDC: 'usd-coin', USDT: 'tether', DAI: 'dai'
  };
  const result: Record<string, { USD: number }> = {};
  for (const [symbol, id] of Object.entries(map)) {
    const value = Number(payload?.[id]?.usd);
    if (Number.isFinite(value) && value > 0) result[symbol] = { USD: value };
  }
  if (Object.keys(result).length === 0) throw new Error('NO_AUTHORITATIVE_MARKET_PRICES_RETURNED');
  return result;
}
