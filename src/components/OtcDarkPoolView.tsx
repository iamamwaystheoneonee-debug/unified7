import React, { useState } from 'react';
import { ShieldCheck, EyeOff, Layers, ArrowRight, RefreshCw, CheckCircle2, Lock, DollarSign, ExternalLink } from 'lucide-react';

interface OtcDarkPoolViewProps {
  userEmail: string;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export default function OtcDarkPoolView({ userEmail, showToast }: OtcDarkPoolViewProps) {
  const [tradeForm, setTradeForm] = useState({
    side: 'BUY',
    assetSymbol: 'BTC',
    amountUsd: '250000',
    liquidityProvider: 'Wintermute OTC Desk'
  });
  const [isExecuting, setIsExecuting] = useState(false);
  const [executedOrders, setExecutedOrders] = useState<Array<{
    id: string;
    side: string;
    assetSymbol: string;
    amountUsd: number;
    provider: string;
    executionPrice: number;
    darkPoolHash: string;
    timestamp: string;
  }>>([
    {
      id: 'otc_dark_01',
      side: 'BUY',
      assetSymbol: 'BTC',
      amountUsd: 500000,
      provider: 'Wintermute OTC Desk',
      executionPrice: 64180.00,
      darkPoolHash: '0x88f9102938471029384710293847102938471029',
      timestamp: new Date().toLocaleTimeString()
    }
  ]);

  const handleExecuteOtcTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsExecuting(true);
    const amt = parseFloat(tradeForm.amountUsd) || 100000;

    setTimeout(() => {
      setIsExecuting(false);
      const newOrder = {
        id: `otc_dark_${Date.now()}`,
        side: tradeForm.side,
        assetSymbol: tradeForm.assetSymbol,
        amountUsd: amt,
        provider: tradeForm.liquidityProvider,
        executionPrice: tradeForm.assetSymbol === 'BTC' ? 64200.00 : 3450.00,
        darkPoolHash: `0x${Math.random().toString(16).substring(2)}${Math.random().toString(16).substring(2)}`,
        timestamp: new Date().toLocaleTimeString()
      };

      setExecutedOrders(prev => [newOrder, ...prev]);
      showToast(`OTC Dark Pool Block Order Executed: $${amt.toLocaleString()} USD via ${tradeForm.liquidityProvider}`, 'success');
    }, 1200);
  };

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-purple-950 to-slate-900 border border-purple-500/30 rounded-3xl p-6 sm:p-8 text-white shadow-2xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-3 py-1 bg-purple-500/20 text-purple-300 border border-purple-500/30 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
              <EyeOff className="h-3.5 w-3.5 text-purple-400" />
              Institutional Dark Pool OTC Desk
            </span>
            <span className="px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full text-xs font-bold uppercase">
              Zero Market Slippage
            </span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            High-Volume Block Trading & Institutional Dark Pool
          </h2>
          <p className="text-slate-300 text-xs sm:text-sm max-w-2xl leading-relaxed">
            Execute large institutional block trades ($100k - $10M+) directly against top liquidity providers (Wintermute, Cumberland, FalconX) with dark pool privacy shielding to prevent order book front-running.
          </p>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: OTC Execution Form */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-3xl p-6 text-white space-y-4 shadow-xl">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <Layers className="h-4 w-4 text-purple-400" />
            <span>Submit OTC Block Trade Request</span>
          </h3>

          <form onSubmit={handleExecuteOtcTrade} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Order Side</label>
                <select
                  value={tradeForm.side}
                  onChange={e => setTradeForm({ ...tradeForm, side: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-bold"
                >
                  <option value="BUY">BUY Block</option>
                  <option value="SELL">SELL Block</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Asset Symbol</label>
                <select
                  value={tradeForm.assetSymbol}
                  onChange={e => setTradeForm({ ...tradeForm, assetSymbol: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-bold"
                >
                  <option value="BTC">Bitcoin (BTC)</option>
                  <option value="ETH">Ethereum (ETH)</option>
                  <option value="SOL">Solana (SOL)</option>
                  <option value="USDF">Falcon USD (USDF)</option>
                  <option value="XAUT">Tether Gold (XAUT)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Block Amount ($ USD)</label>
              <input
                type="number"
                required
                value={tradeForm.amountUsd}
                onChange={e => setTradeForm({ ...tradeForm, amountUsd: e.target.value })}
                placeholder="250000"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white font-mono font-bold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Liquidity Partner</label>
              <select
                value={tradeForm.liquidityProvider}
                onChange={e => setTradeForm({ ...tradeForm, liquidityProvider: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-bold"
              >
                <option value="Wintermute OTC Desk">Wintermute Trading OTC</option>
                <option value="Cumberland DRW">Cumberland DRW Block Desk</option>
                <option value="FalconX OTC">FalconX Prime OTC</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={isExecuting}
              className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-extrabold text-xs rounded-xl shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.99] disabled:opacity-50"
            >
              {isExecuting ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin text-white" />
                  <span>Executing Dark Pool Order...</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-4 w-4 text-purple-300" />
                  <span>Execute Dark Pool Trade</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Right: Executed Block Trade Audit Log */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-3xl p-6 text-white space-y-4 shadow-xl">
          <h3 className="text-sm font-extrabold text-white flex items-center justify-between border-b border-slate-800 pb-3">
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>Executed Dark Pool Block Orders ({executedOrders.length})</span>
            </span>
            <span className="text-[10px] text-emerald-400 font-mono font-bold bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800">
              PRIVACY SHIELD ACTIVE
            </span>
          </h3>

          <div className="space-y-3">
            {executedOrders.map((ord) => (
              <div key={ord.id} className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                    ord.side === 'BUY' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                  }`}>
                    {ord.side} {ord.assetSymbol}
                  </span>
                  <span className="text-slate-400 text-[10px]">{ord.timestamp}</span>
                </div>

                <div className="flex justify-between items-center text-slate-200 font-bold">
                  <span>Notional Amount: <strong className="text-emerald-400">${ord.amountUsd.toLocaleString()} USD</strong></span>
                  <span className="text-slate-400">Price: ${ord.executionPrice.toFixed(2)}</span>
                </div>

                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-500">
                  <span>Provider: <strong className="text-purple-400">{ord.provider}</strong></span>
                  <span>Dark Pool Hash: <strong className="text-indigo-400">{ord.darkPoolHash.substring(0, 16)}...</strong></span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
