import React, { useState, useEffect } from 'react';
import { PieChart, Sliders, RefreshCw, CheckCircle2, ShieldCheck, ArrowUpRight } from 'lucide-react';

export const PortfolioRebalancerWidget: React.FC<{ showToast: (msg: string, type?: 'success' | 'info' | 'error') => void }> = ({ showToast }) => {
  const [data, setData] = useState<any>(null);
  const [isExecuting, setIsExecuting] = useState(false);

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/sovereign/rebalancer/status');
      const json = await res.json();
      if (json.success) setData(json);
    } catch {
      // Fallback
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleExecuteRebalance = async () => {
    setIsExecuting(true);
    try {
      const res = await fetch('/api/sovereign/rebalancer/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategy: 'Yield-Optimized Target Weighting' })
      });
      const json = await res.json();
      if (json.success) {
        showToast('Portfolio successfully rebalanced to target allocations!', 'success');
        fetchStatus();
      } else {
        showToast('Rebalancing execution failed', 'error');
      }
    } catch {
      showToast('Network error during rebalancing', 'error');
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-400">
            <PieChart className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Sovereign Portfolio Rebalancer & Yield Optimizer</h3>
            <p className="text-xs text-slate-400">Automated Target Weighting & Multi-Asset Allocation</p>
          </div>
        </div>

        <button
          onClick={handleExecuteRebalance}
          disabled={isExecuting}
          className="flex items-center space-x-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs shadow-lg transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isExecuting ? 'animate-spin' : ''}`} />
          <span>{isExecuting ? 'Rebalancing...' : 'Execute Rebalance'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {data?.allocations?.map((item: any, idx: number) => (
          <div key={idx} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white font-mono">{item.asset}</span>
              <span className="text-[10px] text-indigo-400 font-bold">Target: {item.targetWidth || item.targetWeight}%</span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Current: {item.currentWeight}%</span>
              <span className="font-mono text-slate-300">${(item.valuationUsd / 1e6).toFixed(2)}M</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-indigo-500 h-full rounded-full"
                style={{ width: `${Math.min(item.currentWeight, 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
