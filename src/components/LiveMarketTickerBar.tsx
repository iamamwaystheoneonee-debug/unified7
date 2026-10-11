import React from 'react';
import { TrendingUp, ShieldCheck, Zap, Fuel, Activity } from 'lucide-react';

export default function LiveMarketTickerBar() {
  const tickers = [
    { symbol: 'BTC', price: '$64,200.00', change: '+2.4%', isPositive: true },
    { symbol: 'ETH', price: '$3,450.00', change: '+3.1%', isPositive: true },
    { symbol: 'SOL', price: '$148.50', change: '+5.2%', isPositive: true },
    { symbol: 'USDF', price: '$1.000', change: '0.0%', isPositive: true },
    { symbol: 'XAUT', price: '$2,650.00', change: '+1.8%', isPositive: true },
    { symbol: 'USDC', price: '$1.000', change: '0.0%', isPositive: true }
  ];

  return (
    <div className="w-full bg-slate-950/90 border-b border-slate-800 text-white text-[11px] font-mono py-1.5 px-4 flex items-center justify-between overflow-x-auto scrollbar-none gap-6 select-none">
      <div className="flex items-center gap-6 shrink-0">
        <div className="flex items-center gap-1.5 text-blue-400 font-extrabold tracking-wider uppercase">
          <Activity className="h-3.5 w-3.5 text-blue-400" />
          <span>Live Tickers</span>
        </div>

        <div className="flex items-center gap-5">
          {tickers.map((t) => (
            <div key={t.symbol} className="flex items-center gap-1.5 shrink-0">
              <span className="font-bold text-slate-300">{t.symbol}</span>
              <span className="text-white font-black">{t.price}</span>
              <span className={`text-[10px] font-extrabold ${t.isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                {t.change}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="hidden lg:flex items-center gap-4 shrink-0 text-slate-400">
        <div className="flex items-center gap-1.5 text-emerald-400">
          <Zap className="h-3.5 w-3.5" />
          <span>Gas Sponsored: <strong>0.00 Gwei ($0 Gas)</strong></span>
        </div>
        <div className="flex items-center gap-1.5 text-blue-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Manulife Bank (*5740) Interbank Clearing Active</span>
        </div>
      </div>
    </div>
  );
}
