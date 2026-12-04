import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLivePortfolioSync } from '../hooks/useLivePortfolioSync';
import { SendMoveAssetsPanel } from './SendMoveAssetsPanel';
import { WormholeL2BridgePanel } from './WormholeL2BridgePanel';
import { LiveMarketPortfolioTable } from './LiveMarketPortfolioTable';

export const WalletDashboard: React.FC = () => {
  // Browser-wallet signing context and server-authenticated multi-chain inventory are separate.
  const { refetchNow } = useLivePortfolioSync(25000);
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
    .filter((item: any) => item.addressEvidence === 'AUTHENTICATED_USER_WALLET_RECORD' || item.addressEvidence === 'USER_WALLET_AND_IMPORTED_REGISTRY'), [chainAssets]);
  const pricedAssets = useMemo(() => eligibleAssets
    .filter((item: any) => Number.isFinite(Number(item.amount)) && Number.isFinite(Number(item.priceUsd)) && Number(item.priceUsd) > 0), [eligibleAssets]);
  const pricedSubtotal = pricedAssets.reduce((sum: number, item: any) => sum + Number(item.amount) * Number(item.priceUsd), 0);
  const unpricedCount = Math.max(0, eligibleAssets.length - pricedAssets.length);
  const observedAtMs = Date.parse(String(snapshot?.generatedAt || snapshot?.cache?.generatedAt || ''));
  const snapshotAgeMs = Number.isFinite(observedAtMs) ? Math.max(0, Date.now() - observedAtMs) : Infinity;
  const isSnapshotFresh = Boolean(snapshot) && snapshotAgeMs <= 120_000;
  const completeTotal = isSnapshotFresh && snapshot?.valuation?.status === 'LIVE' && snapshot?.valuation?.complete === true &&
    Number.isFinite(Number(snapshot?.valuation?.total)) ? Number(snapshot.valuation.total) : null;
  const providerBalances = useMemo(() => (Array.isArray(snapshot?.observations) ? snapshot.observations : []).filter((item: any) => {
    const observedAt = Date.parse(String(item?.observedAt || ''));
    return item?.source === 'PROVIDER_API' &&
      item?.addressEvidence === 'AUTHENTICATED_PROVIDER_CONNECTION' &&
      String(item?.evidence || '').endsWith('_LIVE_BALANCE_API') &&
      Number.isFinite(Number(item?.amount)) && Number(item.amount) >= 0 &&
      Number.isFinite(observedAt) && observedAt <= Date.now() && Date.now() - observedAt <= 120_000;
  }), [snapshot]);
  const providerUsdBalances = providerBalances.filter((item: any) => String(item.symbol || '').toUpperCase() === 'USD');
  const providerUsdTotal = providerUsdBalances.reduce((sum: number, item: any) => sum + Number(item.amount), 0);
  const combinedUsdSubtotal = (completeTotal ?? (isSnapshotFresh ? pricedSubtotal : 0)) + providerUsdTotal;

  return (
    <div className="space-y-6 text-white max-w-7xl mx-auto">
      <div className="bg-slate-900 border border-slate-800 p-5 sm:p-6 rounded-xl shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Live Multi-Chain Wallet Portfolio</h2>
            <p className="text-xs text-slate-400 mt-1">Wallet-record balances · live market prices · ownership is not cryptographically asserted</p>
            <p className="text-[10px] text-amber-300 mt-1">Spendability is separate: this send panel currently broadcasts native ETH only from the authorized browser signer. Other observed assets are not marked spendable.</p>
          </div>
          <button type="button" onClick={() => void refreshSnapshot()} disabled={refreshing}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50">
            {refreshing ? 'Refreshing…' : 'Refresh live assets'}
          </button>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <span className="text-[11px] uppercase font-semibold text-slate-400 block">Complete Wallet-Record On-Chain Total</span>
            <span className="text-2xl sm:text-3xl font-mono font-bold text-emerald-400">
              {completeTotal !== null ? '
              <span className="text-xs text-slate-400 font-sans"> USD</span>
            </span>
            <p className="text-[11px] text-slate-400 mt-1">
              {completeTotal !== null ? 'Complete: every eligible on-chain balance has a current price.' :
                snapshot ? 'Incomplete: ' + pricedAssets.length + ' priced, ' + unpricedCount + ' unpriced eligible assets. Subtotal is not the total.' :
                'Waiting for authenticated live wallet observations.'}
            </p>
          </div>
          <div className="text-xs text-slate-400 sm:text-right">
            <div>{eligibleAssets.length} eligible wallet-record observations · {chainAssets.length - eligibleAssets.length} imported-only excluded</div>
            <div>{snapshot?.generatedAt ? 'Observed ' + new Date(snapshot.generatedAt).toLocaleString() : 'No observation timestamp'}</div>
            {snapshot && <div>Observation age: {Number.isFinite(snapshotAgeMs) ? Math.round(snapshotAgeMs / 1000) + 's' : 'unknown'}</div>}
            {!isSnapshotFresh && snapshot && <div className="text-amber-300">Snapshot is stale; no fresh total is asserted.</div>}
            {snapshotError && <div className="text-rose-300">{snapshotError}</div>}
          </div>
        </div>
        {eligibleAssets.length > 0 && <div className="max-h-64 overflow-auto divide-y divide-slate-800">
          {eligibleAssets.map((item: any) => <div key={String(item.id)} className="py-2 flex justify-between gap-3 text-xs">
            <div className="min-w-0"><b>{String(item.symbol || 'Unknown')}</b><div className="text-[10px] text-slate-400 truncate">{String(item.network || 'Unknown network')} · {String(item.address || '')}</div></div>
            <div className="text-right tabular-nums"><div>{String(item.amount)}</div><div className="text-[10px] text-slate-400">{Number.isFinite(Number(item.priceUsd)) && Number(item.priceUsd) > 0 ? '$' + (Number(item.amount) * Number(item.priceUsd)).toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'Price unavailable'}</div></div>
          </div>)}
        </div>}
        {providerBalances.length > 0 && <div className="rounded-xl border border-slate-700 bg-slate-800/70 p-3 space-y-2">
          <div>
            <div className="text-xs font-bold text-slate-100">Connected provider cash balances</div>
            <p className="text-[10px] text-slate-400">Live provider-reported amounts in original currencies. CAD is not converted into USD.</p>
          </div>
          <div className="divide-y divide-slate-700">
            {providerBalances.map((item: any, index: number) => <div key={String(item.id || item.network + ':' + item.symbol + ':' + index)} className="py-2 flex justify-between gap-3 text-xs">
              <div className="min-w-0"><b>{String(item.symbol || 'Unknown currency')}</b><div className="text-[10px] text-slate-400 truncate">{String(item.network || 'Connected provider')}</div></div>
              <div className="font-mono tabular-nums">{Number(item.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {String(item.symbol || '')}</div>
            </div>)}
          </div>
          {providerUsdBalances.length > 0 && <div className="rounded-lg border border-blue-900 bg-blue-950/50 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-200">USD-denominated subtotal</div>
            <div className="text-xl font-bold font-mono text-white">${combinedUsdSubtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <p className="text-[10px] text-slate-400">{completeTotal !== null ? 'Complete on-chain valuation plus live USD provider cash. CAD and manual records excluded.' : isSnapshotFresh ? 'Partial subtotal: on-chain valuation is incomplete. Unpriced assets, CAD, and manual records excluded.' : 'On-chain snapshot is stale; this subtotal includes only fresh provider USD cash. On-chain assets, CAD, and manual records excluded.'}</p>
          </div>}
        </div>}
        {snapshot?.limitations?.length > 0 && <p className="text-[10px] text-slate-500">{snapshot.limitations.join(' ')}</p>}
        {snapshotError && !snapshot && <p className="text-xs text-rose-300">{snapshotError}</p>}
      </div>

      {/* Browser-wallet table remains separate from the authenticated multi-chain valuation. */}
      <LiveMarketPortfolioTable />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SendMoveAssetsPanel refetchBalancesNow={refetchNow} />
        <WormholeL2BridgePanel refetchBalancesNow={refetchNow} />
      </div>
    </div>
  );
};
 + completeTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) :
                isSnapshotFresh && pricedAssets.length ? '
              <span className="text-xs text-slate-400 font-sans"> USD</span>
            </span>
            <p className="text-[11px] text-slate-400 mt-1">
              {completeTotal !== null ? 'Complete: every eligible on-chain balance has a current price.' :
                snapshot ? 'Incomplete: ' + pricedAssets.length + ' priced, ' + unpricedCount + ' unpriced eligible assets. Subtotal is not the total.' :
                'Waiting for authenticated live wallet observations.'}
            </p>
          </div>
          <div className="text-xs text-slate-400 sm:text-right">
            <div>{eligibleAssets.length} eligible wallet-record observations · {chainAssets.length - eligibleAssets.length} imported-only excluded</div>
            <div>{snapshot?.generatedAt ? 'Observed ' + new Date(snapshot.generatedAt).toLocaleString() : 'No observation timestamp'}</div>
            {snapshot && <div>Observation age: {Number.isFinite(snapshotAgeMs) ? Math.round(snapshotAgeMs / 1000) + 's' : 'unknown'}</div>}
            {!isSnapshotFresh && snapshot && <div className="text-amber-300">Snapshot is stale; no fresh total is asserted.</div>}
            {snapshotError && <div className="text-rose-300">{snapshotError}</div>}
          </div>
        </div>
        {eligibleAssets.length > 0 && <div className="max-h-64 overflow-auto divide-y divide-slate-800">
          {eligibleAssets.map((item: any) => <div key={String(item.id)} className="py-2 flex justify-between gap-3 text-xs">
            <div className="min-w-0"><b>{String(item.symbol || 'Unknown')}</b><div className="text-[10px] text-slate-400 truncate">{String(item.network || 'Unknown network')} · {String(item.address || '')}</div></div>
            <div className="text-right tabular-nums"><div>{String(item.amount)}</div><div className="text-[10px] text-slate-400">{Number.isFinite(Number(item.priceUsd)) && Number(item.priceUsd) > 0 ? '$' + (Number(item.amount) * Number(item.priceUsd)).toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'Price unavailable'}</div></div>
          </div>)}
        </div>}
        {providerBalances.length > 0 && <div className="rounded-xl border border-slate-700 bg-slate-800/70 p-3 space-y-2">
          <div>
            <div className="text-xs font-bold text-slate-100">Connected provider cash balances</div>
            <p className="text-[10px] text-slate-400">Live provider-reported amounts in original currencies. CAD is not converted into USD.</p>
          </div>
          <div className="divide-y divide-slate-700">
            {providerBalances.map((item: any, index: number) => <div key={String(item.id || item.network + ':' + item.symbol + ':' + index)} className="py-2 flex justify-between gap-3 text-xs">
              <div className="min-w-0"><b>{String(item.symbol || 'Unknown currency')}</b><div className="text-[10px] text-slate-400 truncate">{String(item.network || 'Connected provider')}</div></div>
              <div className="font-mono tabular-nums">{Number(item.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {String(item.symbol || '')}</div>
            </div>)}
          </div>
          {providerUsdBalances.length > 0 && <div className="rounded-lg border border-blue-900 bg-blue-950/50 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-200">USD-denominated subtotal</div>
            <div className="text-xl font-bold font-mono text-white">${combinedUsdSubtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <p className="text-[10px] text-slate-400">{completeTotal !== null ? 'Complete on-chain valuation plus live USD provider cash. CAD and manual records excluded.' : isSnapshotFresh ? 'Partial subtotal: on-chain valuation is incomplete. Unpriced assets, CAD, and manual records excluded.' : 'On-chain snapshot is stale; this subtotal includes only fresh provider USD cash. On-chain assets, CAD, and manual records excluded.'}</p>
          </div>}
        </div>}
        {snapshot?.limitations?.length > 0 && <p className="text-[10px] text-slate-500">{snapshot.limitations.join(' ')}</p>}
        {snapshotError && !snapshot && <p className="text-xs text-rose-300">{snapshotError}</p>}
      </div>

      {/* Browser-wallet table remains separate from the authenticated multi-chain valuation. */}
      <LiveMarketPortfolioTable />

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
                snapshot ? 'Incomplete: ' + pricedAssets.length + ' priced, ' + unpricedCount + ' unpriced eligible assets. Subtotal is not the total.' :
                'Waiting for authenticated live wallet observations.'}
            </p>
          </div>
          <div className="text-xs text-slate-400 sm:text-right">
            <div>{eligibleAssets.length} eligible wallet-record observations · {chainAssets.length - eligibleAssets.length} imported-only excluded</div>
            <div>{snapshot?.generatedAt ? 'Observed ' + new Date(snapshot.generatedAt).toLocaleString() : 'No observation timestamp'}</div>
            {snapshot && <div>Observation age: {Number.isFinite(snapshotAgeMs) ? Math.round(snapshotAgeMs / 1000) + 's' : 'unknown'}</div>}
            {!isSnapshotFresh && snapshot && <div className="text-amber-300">Snapshot is stale; no fresh total is asserted.</div>}
            {snapshotError && <div className="text-rose-300">{snapshotError}</div>}
          </div>
        </div>
        {eligibleAssets.length > 0 && <div className="max-h-64 overflow-auto divide-y divide-slate-800">
          {eligibleAssets.map((item: any) => <div key={String(item.id)} className="py-2 flex justify-between gap-3 text-xs">
            <div className="min-w-0"><b>{String(item.symbol || 'Unknown')}</b><div className="text-[10px] text-slate-400 truncate">{String(item.network || 'Unknown network')} · {String(item.address || '')}</div></div>
            <div className="text-right tabular-nums"><div>{String(item.amount)}</div><div className="text-[10px] text-slate-400">{Number.isFinite(Number(item.priceUsd)) && Number(item.priceUsd) > 0 ? '$' + (Number(item.amount) * Number(item.priceUsd)).toLocaleString('en-US', { maximumFractionDigits: 2 }) : 'Price unavailable'}</div></div>
          </div>)}
        </div>}
        {providerBalances.length > 0 && <div className="rounded-xl border border-slate-700 bg-slate-800/70 p-3 space-y-2">
          <div>
            <div className="text-xs font-bold text-slate-100">Connected provider cash balances</div>
            <p className="text-[10px] text-slate-400">Live provider-reported amounts in original currencies. CAD is not converted into USD.</p>
          </div>
          <div className="divide-y divide-slate-700">
            {providerBalances.map((item: any, index: number) => <div key={String(item.id || item.network + ':' + item.symbol + ':' + index)} className="py-2 flex justify-between gap-3 text-xs">
              <div className="min-w-0"><b>{String(item.symbol || 'Unknown currency')}</b><div className="text-[10px] text-slate-400 truncate">{String(item.network || 'Connected provider')}</div></div>
              <div className="font-mono tabular-nums">{Number(item.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {String(item.symbol || '')}</div>
            </div>)}
          </div>
          {providerUsdBalances.length > 0 && <div className="rounded-lg border border-blue-900 bg-blue-950/50 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-200">USD-denominated subtotal</div>
            <div className="text-xl font-bold font-mono text-white">${combinedUsdSubtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <p className="text-[10px] text-slate-400">{completeTotal !== null ? 'Complete on-chain valuation plus live USD provider cash. CAD and manual records excluded.' : isSnapshotFresh ? 'Partial subtotal: on-chain valuation is incomplete. Unpriced assets, CAD, and manual records excluded.' : 'On-chain snapshot is stale; this subtotal includes only fresh provider USD cash. On-chain assets, CAD, and manual records excluded.'}</p>
          </div>}
        </div>}
        {snapshot?.limitations?.length > 0 && <p className="text-[10px] text-slate-500">{snapshot.limitations.join(' ')}</p>}
        {snapshotError && !snapshot && <p className="text-xs text-rose-300">{snapshotError}</p>}
      </div>

      {/* Browser-wallet table remains separate from the authenticated multi-chain valuation. */}
      <LiveMarketPortfolioTable />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SendMoveAssetsPanel refetchBalancesNow={refetchNow} />
        <WormholeL2BridgePanel refetchBalancesNow={refetchNow} />
      </div>
    </div>
  );
};
