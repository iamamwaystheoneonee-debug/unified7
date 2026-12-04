import React from 'react';
import { ShieldAlert, SlidersHorizontal } from 'lucide-react';
import { Coin, Holding } from '../types';

export interface SmartRebalanceWidgetProps {
  coins: Coin[];
  holdings: Holding[];
  usdBalance: number;
  onExecuteTrade: (
    type: 'BUY' | 'SELL' | 'CONVERT',
    params: { symbol: string; amount: number; fiatAmount: number; targetSymbol?: string }
  ) => void;
  className?: string;
  unifiedAssetSnapshot?: any;
}

/**
 * Rebalancing is displayed as unavailable until authenticated holdings,
 * provider quotes, trade execution, fill verification, and settlement are live.
 */
export default function SmartRebalanceWidget({ holdings, usdBalance, unifiedAssetSnapshot, className = '' }: SmartRebalanceWidgetProps) {
  const snapshotStatus = String(unifiedAssetSnapshot?.valuation?.status || 'UNAVAILABLE');
  return (
    <section className={`rounded-3xl border border-slate-800 bg-slate-950 p-5 text-slate-100 space-y-4 ${className}`}>
      <div className="flex items-center gap-2">
        <SlidersHorizontal className="h-5 w-5 text-amber-300" />
        <h3 className="text-sm font-black">Portfolio rebalancing</h3>
        <span className="ml-auto rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[9px] font-bold uppercase text-amber-200">Execution disabled</span>
      </div>
      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        No live exchange quote, order-fill confirmation, fee calculation, or settlement lifecycle is connected. No rebalance order can be submitted.
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-slate-900 p-3">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">Saved local holdings</div>
          <div className="mt-1 text-lg font-black">{holdings.length}</div>
          <div className="text-[10px] text-slate-500">Not provider-verified</div>
        </div>
        <div className="rounded-xl bg-slate-900 p-3">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">Provider cash observation</div>
          <div className="mt-1 text-lg font-black font-mono">{Number(usdBalance || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} USD</div>
          <div className="text-[10px] text-slate-500">Not necessarily tradeable</div>
        </div>
        <div className="rounded-xl bg-slate-900 p-3">
          <div className="text-[9px] uppercase tracking-wider text-slate-500">On-chain valuation</div>
          <div className="mt-1 text-lg font-black">{snapshotStatus}</div>
          <div className="text-[10px] text-slate-500">Read-only snapshot</div>
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-slate-400">Saved local holdings are shown for reference only. Rebalancing targets and simulated expected returns are not displayed as live recommendations.</p>
    </section>
  );
}
