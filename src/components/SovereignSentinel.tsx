import React from 'react';
import { Shield, AlertCircle, Eye, Globe, Server, Database, Lock } from 'lucide-react';

/**
 * Security monitoring capability disclosure.
 *
 * This component intentionally does not simulate scans, node health, threat
 * levels, mempool alerts, custody controls, or regulatory monitoring.
 * It reports unavailable capabilities until authenticated providers supply
 * current, independently checkable evidence.
 */
export const SovereignSentinel: React.FC = () => {
  const checks = [
    { name: 'Bitcoin mempool / UTXO monitoring', status: 'NOT VERIFIED', detail: 'No live multi-provider monitor result is attached' },
    { name: 'Smart-contract exploit monitoring', status: 'NOT CONNECTED', detail: 'No monitoring provider or alert feed is configured here' },
    { name: 'Regulatory / sanctions monitoring', status: 'NOT CONNECTED', detail: 'No regulator or sanctions-list feed has been queried by this widget' },
    { name: 'Wise API integrity', status: 'SNAPSHOT ONLY', detail: 'A provider snapshot is not a security audit or settlement confirmation' },
    { name: 'Physical vault / gold verification', status: 'NOT VERIFIED', detail: 'No custodian statement, bar inventory, or physical inspection evidence supplied' },
    { name: 'HSM / MPC signer health', status: 'NOT VERIFIED', detail: 'No HSM attestation, signer challenge, or quorum evidence supplied' }
  ];

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-slate-100 space-y-6 shadow-2xl relative overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4 gap-4">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-300">
            <Eye className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-white">Security Monitoring Status</h2>
            <p className="text-sm text-slate-400">Capability and evidence disclosure — no simulated scanning</p>
          </div>
        </div>
        <div className="px-4 py-1 rounded-full text-xs font-black border bg-amber-950 text-amber-300 border-amber-800">
          MONITORING NOT VERIFIED
        </div>
      </div>

      <div className="bg-amber-950/20 border border-amber-900/40 rounded-xl p-4 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-300 leading-relaxed">
          This widget currently performs no continuous mempool scans, node probes, threat analysis, regulatory monitoring, or physical-vault checks. It will not display an all-clear threat level unless a real monitoring source supplies evidence.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {checks.map((check) => (
          <div key={check.name} className="bg-slate-950/60 rounded-xl border border-slate-800 p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-200">{check.name}</span>
              <span className="text-[9px] font-mono font-bold text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded whitespace-nowrap">
                {check.status}
              </span>
            </div>
            <p className="text-[10px] text-slate-500 leading-relaxed">{check.detail}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800 space-y-1">
          <span className="text-[9px] font-bold text-slate-500 uppercase">Provider connectivity</span>
          <p className="text-[10px] font-bold text-amber-300 flex items-center gap-1.5"><Globe className="w-3 h-3" /> Not verified here</p>
        </div>
        <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800 space-y-1">
          <span className="text-[9px] font-bold text-slate-500 uppercase">Node health</span>
          <p className="text-[10px] font-bold text-amber-300 flex items-center gap-1.5"><Server className="w-3 h-3" /> No probe evidence</p>
        </div>
        <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800 space-y-1">
          <span className="text-[9px] font-bold text-slate-500 uppercase">Custody controls</span>
          <p className="text-[10px] font-bold text-amber-300 flex items-center gap-1.5"><Lock className="w-3 h-3" /> Not attested</p>
        </div>
      </div>

      <div className="bg-slate-950/40 border border-slate-800 rounded-xl p-4 flex items-center gap-3">
        <Database className="w-4 h-4 text-slate-500 shrink-0" />
        <p className="text-[10px] text-slate-500 leading-relaxed">
          No balance, custody, transaction, or regulatory status is inferred from this widget. A missing monitoring feed is shown as unavailable, never as a successful check.
        </p>
      </div>
    </div>
  );
};
