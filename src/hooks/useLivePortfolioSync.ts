import { useEffect, useRef, useCallback } from 'react';
import { usePortfolioStore } from '../store/portfolio-store';

/**
 * Reads the configured treasury address through the authenticated server-side
 * RPC aggregator. It does not require a browser wallet extension and never
 * substitutes a hardcoded client-side balance.
 */
export function useLivePortfolioSync(pollIntervalMs: number = 30000) {
  const syncChainBalances = usePortfolioStore((state) => state.syncChainBalances);
  const setActiveAddresses = usePortfolioStore((state) => state.setActiveAddresses);
  const setSyncing = usePortfolioStore((state) => state.setSyncing);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchLiveBalances = useCallback(async () => {
    if (typeof window === 'undefined') return;

    try {
      setSyncing(true);
      const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
      const response = await fetch('/api/sovereign/blockchain/vault-summary', {
        method: 'GET',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        signal: AbortSignal.timeout(25000)
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.success !== true || !Array.isArray(data.assets)) {
        syncChainBalances({}, [], 'unavailable', String(data?.message || data?.error || `Vault RPC read failed (${response.status})`));
        return;
      }

      const pricesResponse = await fetch('/api/prices', {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000)
      }).catch(() => null);
      const pricesData = pricesResponse?.ok ? await pricesResponse.json().catch(() => ({})) : {};

      const completeChainIds = Array.isArray(data.successfulChainIds)
        ? data.successfulChainIds.map(Number).filter((id: number) => Number.isInteger(id) && id > 0)
        : [];
      const holdings: Record<string, {
        amount: string;
        depositAddress: string;
        ticker: string;
        name: string;
        decimals: number;
        network: string;
        priceUsd?: number;
      }> = {};

      for (const asset of data.assets) {
        const chainId = Number(asset?.chainId);
        const symbol = String(asset?.symbol || '').toUpperCase();
        const amount = String(asset?.amount ?? '');
        const decimals = Number(asset?.decimals);
        if (!Number.isInteger(chainId) || !symbol || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(amount) ||
            !Number.isInteger(decimals) || decimals < 0 || decimals > 36 ||
            typeof asset?.walletAddress !== 'string') {
          continue;
        }

        const key = typeof asset.id === 'string' && asset.id.startsWith(`CHAIN:${chainId}:`)
          ? asset.id
          : `CHAIN:${chainId}:${symbol}`;
        const price = Number(pricesData?.[symbol]?.USD);
        holdings[key] = {
          amount,
          depositAddress: asset.walletAddress,
          ticker: symbol,
          name: String(asset.name || symbol),
          decimals,
          network: String(asset.network || `EVM ${chainId}`),
          verifiedAt: typeof asset.verifiedAt === 'string' ? asset.verifiedAt : new Date().toISOString(),
          stale: false,
          ...(Number.isFinite(price) && price > 0 ? { priceUsd: price } : {})
        };
      }

      setActiveAddresses({ selectedVault: String(data.walletAddress || '') || null });
      const partialChainIds = Array.isArray(data.networkStatus)
        ? data.networkStatus
            .filter((item: any) => item?.status !== 'LIVE')
            .map((item: any) => Number(item.chainId))
            .filter((id: number) => Number.isInteger(id) && id > 0)
        : [];
      syncChainBalances(
        holdings,
        completeChainIds,
        data.status === 'LIVE' ? 'live' : 'partial',
        data.status === 'LIVE' ? null : 'Some configured EVM networks or token reads are unavailable; retained balances are marked last-known.',
        partialChainIds
      );
    } catch (error: any) {
      syncChainBalances({}, [], 'unavailable', error?.message || 'Blockchain portfolio sync failed.');
    } finally {
      setSyncing(false);
    }
  }, [setActiveAddresses, setSyncing, syncChainBalances]);

  useEffect(() => {
    void fetchLiveBalances();
    timerRef.current = setInterval(() => { void fetchLiveBalances(); }, pollIntervalMs);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [fetchLiveBalances, pollIntervalMs]);

  return { refetchNow: fetchLiveBalances };
}
