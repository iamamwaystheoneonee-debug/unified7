import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLivePortfolioSync } from '../hooks/useLivePortfolioSync';
import { usePortfolioStore } from '../store/portfolio-store';
import { SendMoveAssetsPanel } from './SendMoveAssetsPanel';
import { WormholeL2BridgePanel } from './WormholeL2BridgePanel';
import { LiveMarketPortfolioTable } from './LiveMarketPortfolioTable';

export const WalletDashboard: React.FC = () => {
  // Browser-wallet signing context and server-authenticated multi-chain inventory are separate.
  const { refetchNow } = useLivePortfolioSync(25000);
  const activeBridges = usePortfolioStore((state) => state.inFlightBridges);
  const isSyncing = usePortfolioStore((state) => state.isSyncing);
  const [snapshot, setSnapshot] = useState<any>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refreshSnapshot = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch('/api/assets/unified', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) throw new Error('LIVE_WALLET_SNAPSHOT_HTTP_' + response.status);
      const payload = await response.json();
      if (!payload?.success || !Array.isArray(payload.observations)) throw new Error(payload?.error || 'LIVE_WALLET_SNAPSHOT_INVALID');
      setSnapshot(payload);
      setSnapshotError(null);
    } catch (error) {
      setSnapshotError(error instanceof Error ? error.message : 'LIVE_WALLET_SNAPSHOT_UNAVAILABLE');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshSnapshot();
    const timer = window.setInterval(() => { void refreshSnapshot(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [refreshSnapshot]);

  const chainAssets = useMemo(() => (Array.isArray(snapshot?.observations) ? snapshot.observations : [])
    .filter((item: any) => item?.source === 'ONCHAIN_RPC'), [snapshot]);
  const eligibleAssets = useMemo(() => chainAssets
    .filter((item: any) => item.addressEvidence !== 'IMPORTED_REGISTRY_UNVERIFIED'), [chainAssets]);
  const pricedAssets = useMemo(() => eligibleAssets
    .filter((item: any) => Number.isFinite(Number(item.amount)) && Number.isFinite(Number(item.priceUsd)) && Number(item.priceUsd) > 0), [eligibleAssets]);
  const pricedSubtotal = pricedAssets.reduce((sum: number, item: any) => sum + Number(item.amount) * Number(item.priceUsd), 0);
  const completeTotal = snapshot?.valuation?.status === 'LIVE' && snapshot?.valuation?.complete === true &&
    Number.isFinite(Number(snapshot?.valuation?.total)) ? Number(snapshot.valuation.total) : null;
  const unpricedCount = Math.max(0, eligibleAssets.length - pricedAssets.length);
  const snapshotAgeMs = Number(snapshot?.cache?.ageMs || 0);
  const isSnapshotFresh = Boolean(snapshot) && (!Number.isFinite(snapshotAgeMs) || snapshotAgeMs <= 120_000);

  return (
    <div className="space-y-6 text-white max-w-7xl mx-auto">
      {/* Dynamic Status Dashboard Header */}
      <div className="bg-slate-900 border border-slate-800 p-5 sm:p-6 rounded-xl shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Live Multi-Chain Wallet Portfolio</h2>
            <p className="text-xs text-slate-400 mt-1">Authenticated wallet-record balances · live market prices · no seeded balances</p>
          </div>
          <button type="button" onClick={() => void refreshSnapshot()} disabled={refreshing}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50">
            {refreshing ? 'Refreshing…' : 'Refresh live assets'}
          </button>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <span className="text-[11px] uppercase font-semibold text-slate-400 block">Complete Verified On-Chain Total</span>
            <span className="text-2xl sm:text-3xl font-mono font-bold text-emerald-400">
              {completeTotal !== null ? '
      <LiveMarketPortfolioTable />

      {/* Interactive Transfer & Interoperability Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SendMoveAssetsPanel refetchBalancesNow={refetchNow} />
        <WormholeL2BridgePanel refetchBalancesNow={refetchNow} />
      </div>
    </div>
  );
};
 + completeTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : pricedAssets.length ? '
      <LiveMarketPortfolioTable />

      {/* Interactive Transfer & Interoperability Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SendMoveAssetsPanel refetchBalancesNow={refetchNow} />
        <WormholeL2BridgePanel refetchBalancesNow={refetchNow} />
      </div>
    </div>
  );
};
 + pricedSubtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' partial' : '—'}
              <span className="text-xs text-slate-400 font-sans"> USD</span>
            </span>
            <p className="text-[11px] text-slate-400 mt-1">
              {completeTotal !== null ? 'Complete: every eligible on-chain balance has a current price.' :
                snapshot ? `Incomplete: ${pricedAssets.length} priced, ${unpricedCount} unpriced eligible assets. Subtotal is not the total.` :
                'Waiting for authenticated live wallet observations.'}
            </p>
          </div>
          <div className="text-xs text-slate-400 sm:text-right">
            <div>{eligibleAssets.length} verified wallet observations · {chainAssets.length - eligibleAssets.length} imported-only excluded</div>
            <div>{snapshot?.generatedAt ? 'Observed ' + new Date(snapshot.generatedAt).toLocaleString() : 'No observation timestamp'}</div>
            {snapshot?.cache && <div>Snapshot cache age: {Math.max(0, Math.round(snapshotAgeMs / 1000))}s</div>}
            {!isSnapshotFresh && snapshot && <div className="text-amber-300">Snapshot is stale; refresh did not return a fresh observation.</div>}
            {snapshotError && <div className="text-rose-300">{snapshotError}</div>}
          </div>
        </div>
        {eligibleAssets.length > 0 && <div className="max-h-64 overflow-auto divide-y divide-slate-800">
          {eligibleAssets.map((item: any) => <div key={String(item.id)} className="py-2 flex justify-between gap-3 text-xs">
            <div className="min-w-0"><b>{String(item.symbol || 'Unknown')}</b><div className="text-[10px] text-slate-400 truncate">{String(item.network || 'Unknown network')} · {String(item.address || '')}</div></div>
            <div className="text-right tabular-nums"><div>{String(item.amount)}</div><div className="text-[10px] text-slate-400">{Number.isFinite(Number(item.priceUsd)) && Number(item.priceUsd) > 0 ? '
      <LiveMarketPortfolioTable />

      {/* Interactive Transfer & Interoperability Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SendMoveAssetsPanel refetchBalancesNow={refetchNow} />
        <WormholeL2BridgePanel refetchBalancesNow={refetchNow} />
      </div>
    </div>
  );
};
 + (Number(item.amount) * Number(item.priceUsd)).toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'Price unavailable'}</div></div>
          </div>)}
        </div>}
        {snapshot?.limitations?.length > 0 && <p className="text-[10px] text-slate-500">{snapshot.limitations.join(' ')}</p>}
      </div>

      {/* Legacy market table is retained for browser-wallet send context; it is not the consolidated valuation. */}
      <LiveMarketPortfolioTable />
      <LiveMarketPortfolioTable />

      {/* Interactive Transfer & Interoperability Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SendMoveAssetsPanel refetchBalancesNow={refetchNow} />
        <WormholeL2BridgePanel refetchBalancesNow={refetchNow} />
      </div>
    </div>
  );
};
