import React from 'react';
import { Receipt, ShieldCheck, Download, ExternalLink, Copy, Check, X, Building2, Landmark, CheckCircle2 } from 'lucide-react';

export interface WireReceiptData {
  txId: string;
  clearingReference: string;
  amountCad: number;
  amountUsd: number;
  exchangeRate: number;
  timestamp: string;
  accountHolder: string;
  recipientEmail: string;
}

interface WireReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  receiptData: WireReceiptData;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export default function WireReceiptModal({ isOpen, onClose, receiptData, showToast }: WireReceiptModalProps) {
  const [copied, setCopied] = React.useState(false);

  if (!isOpen || !receiptData) return null;

  const handleCopyHash = () => {
    const text = `Wire Receipt #${receiptData.txId}\nLynx Ref: ${receiptData.clearingReference}\nAmount: $${receiptData.amountCad.toLocaleString('en-US', { minimumFractionDigits: 2 })} CAD\nBeneficiary: ${receiptData.accountHolder} (Manulife Bank Acct #1815740)\nIntermediary SWIFT: ROYCCAT2 (RBC 200 Bay St, Toronto)`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    showToast('Copied full wire receipt details to clipboard', 'info');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-blue-500/30 rounded-3xl max-w-lg w-full p-6 text-white shadow-2xl space-y-5 relative overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-blue-500/20 text-blue-400 rounded-xl border border-blue-500/30">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">Official Interbank Wire Receipt</h3>
              <p className="text-xs text-slate-400 font-mono">Payments Canada Lynx RTGS Clearing Receipt</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Amount Badge */}
        <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 text-center space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Total Amount Dispatched</span>
          <span className="text-2xl font-black font-mono text-emerald-400 block">
            ${receiptData.amountCad.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CAD
          </span>
          <span className="text-xs font-mono text-slate-400 block">
            (${receiptData.amountUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD equivalent)
          </span>
        </div>

        {/* Detailed Wire Parameters Grid */}
        <div className="space-y-2 text-xs font-mono bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 divide-y divide-slate-800/60">
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400 font-bold">Transaction Tracking ID:</span>
            <span className="text-white font-bold">{receiptData.txId}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400 font-bold">Lynx Clearing Reference:</span>
            <span className="text-amber-400 font-bold bg-amber-950/60 px-2 py-0.5 rounded border border-amber-800/60">{receiptData.clearingReference}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400 font-bold">Beneficiary Name:</span>
            <span className="text-white font-bold">{receiptData.accountHolder}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400 font-bold">Manulife Account:</span>
            <span className="text-white font-bold">Transit 05012 / Inst 540 / Acct 1815740</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400 font-bold">Intermediary Bank:</span>
            <span className="text-purple-300 font-bold">Royal Bank of Canada (200 Bay St)</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400 font-bold">Intermediary SWIFT:</span>
            <span className="text-emerald-400 font-bold">ROYCCAT2 (Bank ID: 00300002)</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400 font-bold">Intermediary Credit Acct:</span>
            <span className="text-white font-bold">1183326 (MANULIFE BANK OF CANADA)</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400 font-bold">Further Credit To:</span>
            <span className="text-emerald-300 font-bold">{receiptData.accountHolder} (#1815740)</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400 font-bold">Settlement Status:</span>
            <span className="text-emerald-400 font-bold flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>DISPATCHED & RECONCILED</span>
            </span>
          </div>
        </div>

        {/* Manulife Upload Note */}
        <div className="p-3 bg-blue-950/40 border border-blue-800/40 rounded-2xl flex items-start gap-2.5 text-[11px] text-blue-200">
          <ShieldCheck className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
          <span>
            You can upload this official receipt directly under "Upload Documents" on Manulife Bank Online or reference Lynx Code <strong>{receiptData.clearingReference}</strong> at 1-877-765-2265.
          </span>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleCopyHash}
            className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            <span>Copy Receipt Details</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
