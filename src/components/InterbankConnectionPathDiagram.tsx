import React from 'react';
import { Landmark, ShieldCheck, Globe, Building2, User, AlertCircle } from 'lucide-react';

export interface InterbankConnectionPathProps {
  amountCad: number;
  clearingRef: string;
  lynxPcrn: string;
  swiftUetr: string;
  manulifeConfirmId: string;
  timestamp: string;
}

export const InterbankConnectionPathDiagram: React.FC<InterbankConnectionPathProps> = ({
  amountCad, clearingRef, lynxPcrn, swiftUetr, manulifeConfirmId, timestamp
}) => {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-2xl relative overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4 gap-3">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-slate-800 border border-slate-700 rounded-xl text-slate-300">
            <Landmark className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Wire Record & Reference Path</h3>
            <p className="text-xs text-slate-400">Local record fields only · external bank and Lynx confirmation not connected</p>
          </div>
        </div>
        <span className="px-3 py-1 bg-amber-950 text-amber-300 border border-amber-800 rounded-full text-[10px] font-black uppercase tracking-wider">
          EXTERNAL STATUS NOT VERIFIED
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 relative">
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between"><span className="text-[10px] font-bold text-slate-500 uppercase">Node 1 · Source record</span><Building2 className="w-4 h-4 text-slate-400" /></div>
          <div className="text-xs font-bold text-white">Local ledger entry</div>
          <div className="text-[10px] text-slate-400">Recorded debit amount</div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-slate-300 font-bold">CA${amountCad.toLocaleString('en-CA', { minimumFractionDigits: 2 })}</div>
        </div>
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between"><span className="text-[10px] font-bold text-slate-500 uppercase">Node 2 · Intermediary</span><Globe className="w-4 h-4 text-slate-400" /></div>
          <div className="text-xs font-bold text-white">Not independently confirmed</div>
          <div className="text-[10px] text-slate-400">No authenticated intermediary-bank callback is connected</div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-amber-300">NOT VERIFIED</div>
        </div>
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between"><span className="text-[10px] font-bold text-slate-500 uppercase">Node 3 · Lynx reference</span><ShieldCheck className="w-4 h-4 text-slate-400" /></div>
          <div className="text-xs font-bold text-white">Reference supplied</div>
          <div className="text-[10px] font-mono text-slate-300 break-all">PCRN: {lynxPcrn || 'Not supplied'}</div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-amber-300">External status not queried</div>
        </div>
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between"><span className="text-[10px] font-bold text-slate-500 uppercase">Node 4 · Receiving bank</span><Landmark className="w-4 h-4 text-slate-400" /></div>
          <div className="text-xs font-bold text-white">Bank adapter unavailable</div>
          <div className="text-[10px] font-mono text-slate-300 break-all">Reference: {manulifeConfirmId || 'Not supplied'}</div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-amber-300">Not a bank confirmation</div>
        </div>
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between"><span className="text-[10px] font-bold text-slate-500 uppercase">Node 5 · Beneficiary</span><User className="w-4 h-4 text-slate-400" /></div>
          <div className="text-xs font-bold text-white">Credit not confirmed</div>
          <div className="text-[10px] text-slate-400">No beneficiary-bank acknowledgement is available</div>
          <div className="pt-1 border-t border-slate-900 text-[10px] text-amber-300">NOT VERIFIED</div>
        </div>
      </div>

      <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs font-mono space-y-2">
        <div className="flex items-center justify-between text-slate-400 border-b border-slate-900 pb-2 gap-2">
          <span>Local reference: <strong className="text-white">{clearingRef || 'Not supplied'}</strong></span>
          <span>Record time: <strong className="text-slate-300">{timestamp || 'Not supplied'}</strong></span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] pt-1">
          <div className="text-slate-400">UETR supplied in record: <span className="text-slate-300 font-bold break-all">{swiftUetr || 'Not supplied'}</span></div>
          <div className="text-slate-400">Message schema: <span className="text-slate-300 font-bold">pacs.008.001.08 reference only</span></div>
        </div>
      </div>
      <p className="flex items-start gap-2 text-[11px] text-amber-300"><AlertCircle className="w-4 h-4 shrink-0" /> A local debit, reference number, UETR, or generated ISO 20022 document does not prove submission, clearing, beneficiary credit, or final settlement.</p>
    </div>
  );
};
