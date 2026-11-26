import React, { useState, useEffect } from 'react';
import { Activity, ShieldCheck, CheckCircle2, Globe, Server, RefreshCw } from 'lucide-react';

export const SovereignUniversalStatusWidget: React.FC = () => {
  const [gatewayData, setGatewayData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetchGatewayStatus = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/sovereign/universal/gateway-status');
      const data = await res.json();
      if (data.success) {
        setGatewayData(data);
      }
    } catch {
      // No fallback fixture is used
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchGatewayStatus();
  }, []);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Universal Gateway & Interbank Telemetry Status</h3>
            <p className="text-xs text-slate-400">Status display only; provider confirmation not available</p>
          </div>
        </div>

        <button
          onClick={fetchGatewayStatus}
          disabled={isLoading}
          className="flex items-center space-x-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-400' : ''}`} />
          <span>{isLoading ? 'Polling Gateways...' : 'Refresh Telemetry'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Primary Bank</span>
          <h4 className="text-sm font-bold text-white">Manulife Bank of Canada</h4>
          <p className="text-[11px] text-slate-400 font-mono">Account details withheld</p>
          <div className="flex items-center space-x-1 text-emerald-400 text-[10px] font-bold pt-1">
            <CheckCircle2 className="w-3 h-3" />
            <span>STATUS NOT VERIFIED</span>
          </div>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Interbank Clearing</span>
          <h4 className="text-sm font-bold text-white">Payments Canada Lynx RTGS</h4>
          <p className="text-[11px] text-slate-400 font-mono">External confirmation unavailable</p>
          <div className="flex items-center space-x-1 text-emerald-400 text-[10px] font-bold pt-1">
            <CheckCircle2 className="w-3 h-3" />
            <span>STATUS NOT VERIFIED</span>
          </div>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Treasury Reserves</span>
          <h4 className="text-sm font-bold text-white">Balance not verified</h4>
          <p className="text-[11px] text-slate-400 font-mono">Multi-Asset EVM & SegWit Vault</p>
          <div className="flex items-center space-x-1 text-emerald-400 text-[10px] font-bold pt-1">
            <CheckCircle2 className="w-3 h-3" />
            <span>STATUS NOT VERIFIED</span>
          </div>
        </div>
      </div>
    </div>
  );
};
