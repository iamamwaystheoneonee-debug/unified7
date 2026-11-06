import React, { useState, useEffect } from 'react';
import { Activity, Radio, Cpu, Wifi, CheckCircle2 } from 'lucide-react';
import { liveWatcher, ChainEventTelemetry } from '../lib/live-blockchain-watcher.js';

export const LiveBlockchainStreamWidget: React.FC = () => {
  const [latestEvent, setLatestEvent] = useState<ChainEventTelemetry | null>(null);
  const [eventCount, setEventCount] = useState(0);

  useEffect(() => {
    const unsubscribe = liveWatcher.subscribe((event) => {
      setLatestEvent(event);
      setEventCount(prev => prev + 1);
    });
    return () => unsubscribe();
  }, []);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 animate-pulse">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white tracking-tight">Live On-Chain Event Stream & RPC Watcher</h3>
            <p className="text-[11px] text-slate-400">Real-Time Ethereum Mainnet & L2 Block Progression</p>
          </div>
        </div>

        <div className="flex items-center space-x-2 px-2.5 py-1 bg-emerald-950/60 border border-emerald-800 rounded-full text-[10px] text-emerald-400 font-mono font-bold">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span>CONNECTED (WS / RPC)</span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Network</span>
          <span className="text-xs font-bold text-white">{latestEvent?.network || 'Ethereum Mainnet'}</span>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Latest Block Height</span>
          <span className="text-xs font-bold text-emerald-400 font-mono">#{latestEvent?.blockNumber?.toLocaleString() || '21,489,201'}</span>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Events Streamed</span>
          <span className="text-xs font-bold text-blue-400 font-mono">{eventCount} Blocks Captured</span>
        </div>
      </div>
    </div>
  );
};
