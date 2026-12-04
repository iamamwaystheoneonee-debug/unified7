import React from 'react';
import { ShieldAlert, Coins, Database } from 'lucide-react';

interface YieldOptimizationViewProps {
  coins: any[];
  holdings: any[];
  usdBalance: number;
  unifiedAssetSnapshot?: any;
  onUpdateHoldings?: (holdings: any[]) => void;
  onAddTransaction?: (transaction: any) => void;
  showToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  onOpenTradeModal?: (symbol: string) => void;
}

/**
 * Read-only yield panel. Local staking/APY projections and reward claims are
 * intentionally not represented as real or spendable assets.
 */
export default function YieldOptimizationView({
  holdings,
  usdBalance,
  unifiedAssetSnapshot
}: YieldOptimizationViewProps) {
  const eligible = Array.isArray(unifiedAssetSnapshot?.observations)
    ? unifiedAssetSnapshot.observations.filter((item: any) =>
        item?.source === 'ONCHAIN_RPC' && item?.status === 'OBSERVED'
      )
    : [];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
        <div className="flex items-center gap-2 text-sm font-bold text-amber-100">
          <ShieldAlert className="h-4 w-4" /> Yield and staking are not enabled
        </div>
        <p className="mt-2 text-xs leading-relaxed text-amber-100/90">
          No verified provider has supplied a claimable reward amount or settlement receipt. APY estimates,
          simulated staking positions, and local reward entries are not counted as assets and cannot be claimed.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5 text-slate-100">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Database className="h-4 w-4" /> Saved local USD record
          </div>
          <div className="mt-3 text-2xl font-black font-mono">
            {Number(usdBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-amber-200">
            Browser-saved record only. Not an authenticated bank balance, provider balance, or spendable cash confirmation.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5 text-slate-100">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Coins className="h-4 w-4" /> On-chain observations
          </div>
          <div className="mt-3 text-2xl font-black font-mono">{eligible.length}</div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            Read-only observations in the current snapshot. An observed balance does not establish staking or yield.
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-800 bg-slate-950 p-5 text-slate-100">
        <h3 className="text-sm font-bold">Saved holdings (not provider-verified)</h3>
        {Array.isArray(holdings) && holdings.length > 0 ? (
          <div className="mt-3 divide-y divide-slate-800">
            {holdings.slice(0, 20).map((item: any, index: number) => (
              <div key={String(item.symbol || index)} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="font-bold text-slate-200">{String(item.symbol || 'Unknown').toUpperCase()}</span>
                <span className="font-mono text-slate-400">{Number(item.amount || 0).toLocaleString(undefined, { maximumFractionDigits: 8 })}</span>
              </div>
            ))}
          </div>
        ) : <p className="mt-3 text-xs text-slate-400">No saved local holdings.</p>}
      </section>

      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-xs leading-relaxed text-slate-400">
        No stake, unstake, reward claim, yield sweep, or balance mutation is available in this view. A live provider adapter,
        destination verification, and externally confirmed transaction receipt are required before those actions can be enabled.
      </div>
    </div>
  );
}
