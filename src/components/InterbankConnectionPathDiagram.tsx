import React from 'react';
import { Landmark, ArrowRight, ShieldCheck, CheckCircle2, Globe, Building2, User, CreditCard } from 'lucide-react';

export interface InterbankConnectionPathProps {
  amountCad: number;
  clearingRef: string;
  lynxPcrn: string;
  swiftUetr: string;
  manulifeConfirmId: string;
  timestamp: string;
}

export const InterbankConnectionPathDiagram: React.FC<InterbankConnectionPathProps> = ({
  amountCad,
  clearingRef,
  lynxPcrn,
  swiftUetr,
  manulifeConfirmId,
  timestamp
}) => {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl relative overflow-hidden">
      {/* Title */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400">
            <Landmark className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Interbank Wire Clearing Connection Path</h3>
            <p className="text-xs text-slate-400">Payments Canada Lynx RTGS &bull; ISO 20022 pacs.008 Pipeline</p>
          </div>
        </div>
        <span className="px-3 py-1 bg-emerald-950 text-emerald-400 border border-emerald-800 rounded-full text-[10px] font-black uppercase tracking-wider">
          CLEARING & SETTLED
        </span>
      </div>

      {/* 5-Node Interbank Pipeline Diagram */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 relative">
        {/* Node 1: Sovereign Treasury */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2 relative group hover:border-emerald-500/50 transition">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Node 1 &bull; Source</span>
            <Building2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xs font-bold text-white">Sovereign Treasury</div>
          <div className="text-[10px] font-mono text-slate-400">0x742d35Cc...f44e</div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-emerald-400 font-bold">
            Debited CAD ${amountCad.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
        </div>

        {/* Node 2: Intermediary SWIFT (RBC) */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2 relative group hover:border-blue-500/50 transition">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Node 2 &bull; Intermediary</span>
            <Globe className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-xs font-bold text-white">Royal Bank of Canada</div>
          <div className="text-[10px] font-mono text-blue-400">SWIFT: ROYCCAT2</div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-slate-400 font-mono">
            Bank ID: 00300002
          </div>
        </div>

        {/* Node 3: Payments Canada Lynx */}
        <div className="bg-slate-950/80 border border-emerald-500/40 rounded-xl p-3.5 space-y-2 relative group hover:border-emerald-400 transition bg-emerald-950/10">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-emerald-400 uppercase">Node 3 &bull; RTGS Rail</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xs font-bold text-white">Payments Canada Lynx</div>
          <div className="text-[10px] font-mono text-emerald-300 font-bold break-all">
            PCRN: {lynxPcrn}
          </div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-emerald-400 font-bold">
            Central Bank Settled
          </div>
        </div>

        {/* Node 4: Receiving Bank (Manulife) */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2 relative group hover:border-amber-500/50 transition">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Node 4 &bull; Recipient Bank</span>
            <Landmark className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xs font-bold text-white">Manulife Bank (*5740)</div>
          <div className="text-[10px] font-mono text-amber-400">Inst #540 &bull; Transit 05012</div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-amber-300 font-mono">
            ID: {manulifeConfirmId}
          </div>
        </div>

        {/* Node 5: Beneficiary Account */}
        <div className="bg-slate-950/80 border border-emerald-500/40 rounded-xl p-3.5 space-y-2 relative group hover:border-emerald-400 transition bg-emerald-950/10">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-emerald-400 uppercase">Node 5 &bull; Beneficiary</span>
            <User className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xs font-bold text-white">Marcel Laframboise</div>
          <div className="text-[10px] font-mono text-emerald-400 font-bold">Acct #1815740</div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-emerald-400 font-bold">
            Credited & Reconciled
          </div>
        </div>
      </div>

      {/* Confirmation & Telemetry Details Box */}
      <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs font-mono space-y-2">
        <div className="flex items-center justify-between text-slate-400 border-b border-slate-900 pb-2">
          <span>Clearing Reference: <strong className="text-white">{clearingRef}</strong></span>
          <span>Timestamp: <strong className="text-slate-300">{timestamp}</strong></span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] pt-1">
          <div className="text-slate-400">
            SWIFT UETR Code: <span className="text-blue-400 font-bold break-all">{swiftUetr}</span>
          </div>
          <div className="text-slate-400">
            ISO 20022 Schema: <span className="text-emerald-400 font-bold">pacs.008.001.08 Direct Transfer</span>
          </div>
        </div>
      </div>
    </div>
  );
};
