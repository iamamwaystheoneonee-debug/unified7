/**
 * Server-side market price enrichment. Missing/stale/failed prices remain null.
 * No fallback or hard-coded reference rates are ever presented as live prices.
 */
import type { UnifiedAssetObservation } from './unified-asset-registry';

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
function marketTokenAddress(network: string, address: string): string {
  return network === 'solana mainnet-beta' ? address : address.toLowerCase();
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
  const observedAt = new Date().toISOString();
  const nativeIds = [...new Set(observations.map((item) =>
    item.source === 'ONCHAIN_RPC' && !item.contractAddress
      ? NATIVE_IDS[(item.network + ':' + item.symbol).toLowerCase()] : undefined
  ).filter((id): id is string => Boolean(id)))];
  if (nativeIds.length) {
    try {
      const url = 'https://api.coingecko.com/api/v3/simple/price?ids=' +
        encodeURIComponent(nativeIds.join(',')) + '&vs_currencies=usd';
      const payload = await requestJson(url, apiKey);
      for (const id of nativeIds) {
        const price = Number(payload?.[id]?.usd);
        if (Number.isFinite(price) && price > 0) prices.set('native:' + id, price);
      }
    } catch { /* report unavailable; never substitute a cached or hard-coded rate */ }
  }
  const groups = new Map<string, string[]>();
  for (const item of observations) {
    if (item.source !== 'ONCHAIN_RPC' || !item.contractAddress || Number(item.amount) === 0) continue;
    const network = item.network.toLowerCase();
    const platform = PLATFORM_BY_NETWORK[network];
    if (!platform) continue;
    const list = groups.get(platform) || [];
    const address = marketTokenAddress(network, item.contractAddress);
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
      } catch { /* partial price coverage is explicit below */ }
    }
  }
  const enriched = observations.map((item) => {
    const network = item.network.toLowerCase();
    const nativeId = NATIVE_IDS[network + ':' + item.symbol.toLowerCase()];
    const platform = PLATFORM_BY_NETWORK[network];
    let price: number | null = null;
    if (item.source === 'ONCHAIN_RPC') {
      if (item.contractAddress) {
        if (platform) price = prices.get('token:' + platform + ':' + marketTokenAddress(network, item.contractAddress)) ?? null;
      } else if (nativeId) {
        price = prices.get('native:' + nativeId) ?? null;
      }
    }
    return {
      ...item, priceUsd: price,
      priceSource: price === null ? null : 'CoinGecko',
      priceObservedAt: price === null ? null : observedAt
    };
  });
  const pricedCount = enriched.filter((item) => item.priceUsd !== null).length;
  const observedCount = enriched.filter((item) => item.source === 'ONCHAIN_RPC').length;
  return {
    observations: enriched,
    status: pricedCount === 0 ? 'UNAVAILABLE' : pricedCount === observedCount ? 'LIVE' : 'PARTIAL',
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

/** Aggregate observations by source and asset identity without double-counting custody layers. */
export function summarizePortfolio(observations: PricedObservation[], networks: Array<{ errors: number }>) {
  const groups = new Map<string, {
    source: PricedObservation['source'];
    network: string;
    symbol: string;
    contractAddress: string | null;
    amountUnits: bigint;
    scale: number;
    observedUsd: number;
    unpricedCount: number;
    observationCount: number;
  }>();
  for (const item of observations) {
    if (item.source === 'IMPORTED_REGISTRY' || item.addressEvidence === 'IMPORTED_REGISTRY_UNVERIFIED' || !/^-?\d+(\.\d+)?$/.test(item.amount)) continue;
    const key = JSON.stringify([item.source, item.chainId ?? item.network, item.contractAddress || item.symbol]);
    const group = groups.get(key) || {
      source: item.source, network: item.network, symbol: item.symbol, contractAddress: item.contractAddress,
      amountUnits: 0n, scale: 0, observedUsd: 0, unpricedCount: 0, observationCount: 0
    };
    const [whole, fraction = ''] = item.amount.split('.');
    const scale = Math.max(group.scale, fraction.length);
    group.amountUnits = group.amountUnits * 10n ** BigInt(scale - group.scale) +
      BigInt(whole + fraction) * 10n ** BigInt(scale - fraction.length);
    group.scale = scale;
    group.observationCount++;
    const usd = /^0+(\.0+)?$/.test(item.amount) ? 0 : item.source === 'PROVIDER_API' && item.symbol === 'USD' ? Number(item.amount)
      : item.priceUsd === null ? null : Number(item.amount) * item.priceUsd;
    if (usd !== null && Number.isFinite(usd)) group.observedUsd += usd;
    else group.unpricedCount++;
    groups.set(key, group);
  }
  const assets = [...groups.values()].map(({ amountUnits, scale, observedUsd, ...group }) => {
    const absolute = (amountUnits < 0n ? -amountUnits : amountUnits).toString().padStart(scale + 1, '0');
    const amount = (amountUnits < 0n ? '-' : '') +
      (scale ? absolute.slice(0, -scale) + '.' + absolute.slice(-scale) : absolute);
    return { ...group, amount, observedUsd: group.observationCount > group.unpricedCount ? observedUsd : null };
  });
  const chainAssets = assets.filter((asset) => asset.source === 'ONCHAIN_RPC');
  const pricedAssetsCount = chainAssets.filter((asset) => asset.observedUsd !== null).length;
  const unpricedAssetsCount = chainAssets.filter((asset) => asset.unpricedCount > 0).length;
  const subtotal = pricedAssetsCount ? chainAssets.reduce((sum, asset) => sum + (asset.observedUsd ?? 0), 0) : null;
  const complete = subtotal !== null && unpricedAssetsCount === 0 && networks.every((network) => network.errors === 0);
  return {
    assets,
    valuation: {
      status: complete ? 'LIVE' : (chainAssets.length ? 'PARTIAL' : 'UNAVAILABLE'),
      currency: 'USD', total: complete ? subtotal : null, observedSubtotal: subtotal, scope: 'ONCHAIN_RPC_ONLY',
      pricedAssetsCount, unpricedAssetsCount, excludesInternalLedger: true
    }
  };
}
