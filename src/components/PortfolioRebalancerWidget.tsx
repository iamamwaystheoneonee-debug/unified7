import React, { useState, useEffect } from 'react';
import { PieChart, RefreshCw } from 'lucide-react';

export const PortfolioRebalancerWidget: React.FC<{ showToast: (msg: string, type?: 'success' | 'info' | 'error') => void }> = ({ showToast: _showToast }) => {
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetchStatus = async () => {
    setIsLoading(true);
    try {
      const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
      const res = await fetch('/api/assets/unified', {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        credentials: 'include',
        cache: 'no-store'
      });
      const json = await res.json();
      if (!res.ok || !json?.success || !Array.isArray(json.observations)) {
        setData(null);
        return;
      }
      const priced = json.observations.map((item: any) => {
        const amount = Number(item.amount);
        const price = Number(item.priceUsd);
        const hasPrice = Number.isFinite(amount) && Number.isFinite(price) && price > 0;
        return {
          asset: String(item.symbol || 'UNKNOWN'),
          network: String(item.network || 'Unknown network'),
          source: String(item.source || 'UNKNOWN'),
          balance: Number.isFinite(amount) ? amount : 0,
          priceUsd: hasPrice ? price : null,
          valuationUsd: hasPrice ? amount * price : null
        };
      });
      setData({
        allocations: priced,
        portfolioTotalUsd: typeof json.valuation?.total === 'number' ? json.valuation.total : null,
        valuationStatus: String(json.valuation?.status || 'UNAVAILABLE'),
        generatedAt: String(json.generatedAt || '')
      });
    } catch {
      setData(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchStatus();
    const interval = window.setInterval(() => { void fetchStatus(); }, 15 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-400">
            <PieChart className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Portfolio Asset Inventory</h3>
            <p className="text-xs text-slate-400">Source-separated observations · no automatic trades are enabled</p>
          </div>
        </div>
        <button onClick={() => void fetchStatus()} disabled={isLoading} className="flex items-center space-x-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {data ? (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-lg bg-slate-800 px-3 py-2">On-chain valuation: {data.portfolioTotalUsd === null ? 'Unavailable / partial' : '$' + data.portfolioTotalUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
            <span className="rounded-lg bg-slate-800 px-3 py-2">Pricing: {data.valuationStatus}</span>
            <span className="rounded-lg bg-slate-800 px-3 py-2">{data.allocations.length} asset observations</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.allocations.map((item: any, idx: number) => (
              <div key={item.asset + item.network + item.source + idx} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white font-mono">{item.asset}</span>
                  <span className="text-[10px] text-slate-400">{item.source}</span>
                </div>
                <div className="text-[10px] text-slate-500">{item.network}</div>
                <div className="text-xs text-slate-300 font-mono">{item.balance.toLocaleString(undefined, { maximumFractionDigits: 8 })}</div>
                <div className="text-xs text-slate-400">{item.valuationUsd === null ? 'Unpriced' : '$' + item.valuationUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="text-sm text-slate-400">{isLoading ? 'Loading authenticated asset observations…' : 'No authenticated unified asset snapshot is currently available.'}</p>
      )}
      <div className="rounded-xl border border-amber-700/40 bg-amber-950/20 p-3 text-xs text-amber-200">
        Rebalancing execution is disabled until a verified wallet signer and external exchange execution adapter are connected. Balance observations alone do not authorize a trade.
      </div>
      <button disabled className="w-full cursor-not-allowed rounded-xl bg-slate-700 px-4 py-3 text-xs font-bold text-slate-400">
        Execution adapter not connected
      </button>
    </div>
  );
};
