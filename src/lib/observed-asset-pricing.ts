import type { UnifiedAssetObservation } from './unified-asset-registry';

const platforms: Record<number, string> = {1:'ethereum',10:'optimistic-ethereum',56:'binance-smart-chain',137:'polygon-pos',8453:'base',42161:'arbitrum-one'};
const natives: Record<number, string> = {1:'ethereum',10:'ethereum',56:'binancecoin',137:'polygon-ecosystem-token',8453:'ethereum',42161:'ethereum'};

export function marketPriceIdentity(asset: UnifiedAssetObservation): {path:string; key:string; parameter:string} | null {
  if (asset.source !== 'ONCHAIN_RPC') return null;
  const chain = asset.chainId;
  if (chain !== null && platforms[chain]) {
    if (asset.contractAddress) {
      if (!/^0x[a-fA-F0-9]{40}$/.test(asset.contractAddress)) return null;
      return {path:'simple/token_price/'+platforms[chain],key:asset.contractAddress.toLowerCase(),parameter:'contract_addresses'};
    }
    return {path:'simple/price',key:natives[chain],parameter:'ids'};
  }
  if (chain === null && !asset.contractAddress && asset.network === 'Bitcoin mainnet' && asset.symbol === 'BTC') return {path:'simple/price',key:'bitcoin',parameter:'ids'};
  if (chain === null && asset.network === 'Solana mainnet-beta') {
    if (!asset.contractAddress && asset.symbol === 'SOL') return {path:'simple/price',key:'solana',parameter:'ids'};
    if (asset.contractAddress && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(asset.contractAddress)) return {path:'simple/token_price/solana',key:asset.contractAddress,parameter:'contract_addresses'};
  }
  return null;
}

export async function fetchObservedMarketPrice(asset: UnifiedAssetObservation, apiKey?: string, request: typeof fetch = fetch, now = Date.now()) {
  const identity = marketPriceIdentity(asset);
  if (!identity) return null;
  const params = new URLSearchParams({[identity.parameter]:identity.key,vs_currencies:'usd,cad',include_last_updated_at:'true'});
  try {
    const response = await request('https://api.coingecko.com/api/v3/'+identity.path+'?'+params, {
      headers: apiKey ? {'x-cg-demo-api-key':apiKey} : {},
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return null;
    const data = await response.json();
    const quote = data?.[identity.key];
    if (!quote || typeof quote.usd !== 'number' || typeof quote.cad !== 'number' || !Number.isFinite(quote.usd) || !Number.isFinite(quote.cad) || quote.usd <= 0 || quote.cad <= 0) return null;
    const timestamp = Number(quote.last_updated_at)*1000;
    if (!Number.isFinite(timestamp) || timestamp > now + 60000 || now - timestamp > 900000) return null;
    return {usd:quote.usd,cad:quote.cad,pricedAt:new Date(timestamp).toISOString(),source:'COINGECKO' as const};
  } catch { return null; }
}
