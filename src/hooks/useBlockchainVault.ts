import { useState, useEffect } from 'react';

export interface BlockchainVaultSummary {
  accountHolder: string;
  evmMasterVault: string;
  bitcoinNativeSegWit: string;
  reconciledNetWorthUsd: number | null;
  valuationStatus: string;
  assets: Array<{
    symbol: string;
    name: string;
    balance: number;
    priceUsd: number | null;
    valuationUsd: number | null;
    network: string;
    source: string;
    observedAt: string;
  }>;
}

export interface GasPricesSummary {
  ethereumMainnetGwei: number | null;
  arbitrumGwei: number | null;
  optimismGwei: number | null;
  baseGwei: number | null;
  polygonGwei?: number | null;
  bnbGwei?: number | null;
  recommendedMaxPriorityFeeGwei: number | null;
  updatedAt: string;
  status?: string;
}

function authHeaders(): HeadersInit {
  const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
  return token ? { Authorization: 'Bearer ' + token } : {};
}

export function useBlockchainVault() {
  const [vaultSummary, setVaultSummary] = useState<BlockchainVaultSummary | null>(null);
  const [gasPrices, setGasPrices] = useState<GasPricesSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchVaultSummary = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/assets/unified', {
        headers: authHeaders(),
        credentials: 'include',
        cache: 'no-store'
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !Array.isArray(data.observations)) {
        throw new Error(data?.message || 'Authenticated unified asset snapshot is unavailable');
      }
      const assets = data.observations.map((item: any) => {
        const amount = Number(item.amount);
        const priceUsd = Number(item.priceUsd);
        const hasPrice = Number.isFinite(priceUsd) && priceUsd > 0 && Number.isFinite(amount);
        return {
          symbol: String(item.symbol || 'UNKNOWN'),
          name: String(item.symbol || 'Unknown asset'),
          balance: Number.isFinite(amount) ? amount : 0,
          priceUsd: hasPrice ? priceUsd : null,
          valuationUsd: hasPrice ? amount * priceUsd : null,
          network: String(item.network || 'Unknown network'),
          source: String(item.source || 'UNKNOWN'),
          observedAt: String(item.observedAt || '')
        };
      });
      setVaultSummary({
        accountHolder: '',
        evmMasterVault: '',
        bitcoinNativeSegWit: '',
        reconciledNetWorthUsd: typeof data.valuation?.total === 'number' ? data.valuation.total : null,
        valuationStatus: String(data.valuation?.status || 'UNAVAILABLE'),
        assets
      });
    } catch (err: any) {
      setError(err?.message || 'Unified asset snapshot unavailable');
      setVaultSummary(null);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchGasPrices = async () => {
    try {
      const res = await fetch('/api/sovereign/blockchain/gas-prices', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success) setGasPrices(data.gasPrices);
      else setGasPrices(null);
    } catch {
      setGasPrices(null);
    }
  };

  useEffect(() => {
    void fetchVaultSummary();
    void fetchGasPrices();
  }, []);

  return { vaultSummary, gasPrices, isLoading, error, refetchVault: fetchVaultSummary, refetchGas: fetchGasPrices };
}
