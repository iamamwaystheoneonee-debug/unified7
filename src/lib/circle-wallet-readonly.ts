export interface CircleProviderBalance {
  provider: 'Circle';
  profileType: string;
  currency: string;
  amount: string;
  available: string;
  hold: '0';
  providerAccountRef: string;
  observedAt: string;
}

const MAINNETS = new Set(['ETH', 'BASE', 'ARB', 'MATIC', 'SOL', 'AVAX', 'OP', 'APTOS', 'NEAR', 'NOBLE', 'SUI']);

export function normalizeCircleWalletBalances(payload: unknown, walletId: string, observedAt = new Date().toISOString()): CircleProviderBalance[] {
  const tokenBalances = (payload as any)?.data?.tokenBalances;
  if (!Array.isArray(tokenBalances) || tokenBalances.length > 10_000) throw new Error('CIRCLE_BALANCE_SNAPSHOT_INVALID');
  return tokenBalances.map((entry: any) => {
    const token = entry?.token;
    const chain = typeof token?.blockchain === 'string' ? token.blockchain.toUpperCase() : '';
    const currency = typeof token?.symbol === 'string' ? token.symbol.toUpperCase() : '';
    const amount = typeof entry?.amount === 'string' ? entry.amount : '';
    const tokenRef = typeof token?.id === 'string' ? token.id
      : typeof token?.tokenAddress === 'string' ? token.tokenAddress.toLowerCase() : 'native';
    if (!MAINNETS.has(chain) || !/^[A-Z0-9]{2,12}$/.test(currency) || !/^\d+(?:\.\d+)?$/.test(amount) || amount.length > 80) {
      throw new Error('CIRCLE_BALANCE_SNAPSHOT_INVALID');
    }
    return {
      provider: 'Circle', profileType: chain, currency, amount, available: amount, hold: '0',
      providerAccountRef: `${walletId}:${chain}:${tokenRef}`, observedAt
    };
  });
}

/** Read-only Circle Programmable Wallet balance query; production API only. */
export async function fetchCircleProductionWalletBalances(options: {
  apiKey: string;
  walletId: string;
  fetcher?: typeof fetch;
  observedAt?: string;
}): Promise<CircleProviderBalance[]> {
  if (!options.apiKey.trim() || !/^[A-Za-z0-9-]{8,128}$/.test(options.walletId)) {
    throw new Error('CIRCLE_PRODUCTION_WALLET_NOT_CONFIGURED');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await (options.fetcher || fetch)(
      `https://api.circle.com/v1/w3s/wallets/${encodeURIComponent(options.walletId)}/balances?includeAll=true`,
      { method: 'GET', headers: { Authorization: `Bearer ${options.apiKey}`, Accept: 'application/json' }, signal: controller.signal }
    );
    if (!response.ok) throw new Error('CIRCLE_BALANCE_READ_FAILED');
    return normalizeCircleWalletBalances(await response.json(), options.walletId, options.observedAt);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('CIRCLE_')) throw error;
    throw new Error('CIRCLE_BALANCE_READ_FAILED');
  } finally {
    clearTimeout(timeout);
  }
}
