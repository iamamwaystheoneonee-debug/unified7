import React, { useState } from 'react';
import { X, Download, FileCode, Landmark, Copy, Check, AlertCircle } from 'lucide-react';
import { InterbankConnectionPathDiagram } from './InterbankConnectionPathDiagram.js';

export interface WireTransactionDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  txDetails?: {
    txId: string;
    clearingRef: string;
    lynxPcrn: string;
    swiftUetr: string;
    manulifeConfirmId: string;
    amountCad: number;
    amountUsd: number;
    exchangeRate: number;
    timestamp: string;
    accountHolder: string;
    recipientEmail: string;
    status: string;
    hmacSeal: string;
  };
}

export const WireTransactionDetailModal: React.FC<WireTransactionDetailModalProps> = ({ isOpen, onClose, txDetails }) => {
  const [copied, setCopied] = useState(false);
  if (!isOpen) return null;

  const copyPcrn = async () => {
    if (!txDetails?.lynxPcrn) return;
    try {
      await navigator.clipboard.writeText(txDetails.lynxPcrn);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-3xl w-full p-6 sm:p-8 space-y-6 shadow-2xl text-white relative my-8">
        <button onClick={onClose} className="absolute top-5 right-5 p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-full transition">
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center space-x-3 border-b border-slate-800 pb-4">
          <div className="p-3 bg-slate-800 border border-slate-700 rounded-2xl text-slate-300">
            <Landmark className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-black text-white tracking-tight">Wire Transaction Record</h2>
            <p className="text-xs text-slate-400">Local ledger and reference details · external settlement is not verified here</p>
          </div>
        </div>

        {!txDetails ? (
          <div className="rounded-xl border border-slate-700 bg-slate-950 p-5 text-sm text-slate-300">
            No transaction record was selected. Choose an existing ledger transaction to inspect its recorded amount and references. No default transaction or bank details are inserted.
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-amber-700/40 bg-amber-950/20 p-4 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-300 shrink-0" />
              <div className="space-y-1">
                <div className="text-sm font-bold text-amber-200">External settlement status: NOT VERIFIED</div>
                <p className="text-xs text-slate-300">This view preserves the supplied local transaction fields. A PCRN, UETR, bank reference, local status, or HMAC value is not independent proof of clearing or beneficiary credit.</p>
              </div>
            </div>

            <InterbankConnectionPathDiagram
              amountCad={txDetails.amountCad}
              clearingRef={txDetails.clearingRef}
              lynxPcrn={txDetails.lynxPcrn}
              swiftUetr={txDetails.swiftUetr}
              manulifeConfirmId={txDetails.manulifeConfirmId}
              timestamp={txDetails.timestamp}
            />

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-slate-500 text-[10px] block">LOCAL TRANSACTION ID</span>
                  <span className="text-slate-200 font-bold break-all">{txDetails.txId || 'Not supplied'}</span>
                </div>
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-slate-500 text-[10px] block">LOCAL RECORD STATUS</span>
                  <span className="text-amber-300 font-bold break-all">{txDetails.status || 'Not supplied'}</span>
                </div>
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-slate-500 text-[10px] block">PAYMENTS CANADA PCRN (SUPPLIED)</span>
                  <span className="text-slate-300 font-bold break-all">{txDetails.lynxPcrn || 'Not supplied'}</span>
                </div>
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-slate-500 text-[10px] block">SWIFT UETR (SUPPLIED)</span>
                  <span className="text-slate-300 font-bold break-all">{txDetails.swiftUetr || 'Not supplied'}</span>
                </div>
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-slate-500 text-[10px] block">CAD AMOUNT IN LOCAL RECORD</span>
                  <span className="text-slate-200 font-bold">CA${Number(txDetails.amountCad || 0).toLocaleString('en-CA', { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-slate-500 text-[10px] block">USD EQUIVALENT RECORDED LOCALLY</span>
                  <span className="text-slate-200 font-bold">US${Number(txDetails.amountUsd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                  <span className="text-[9px] text-slate-500">Rate {Number(txDetails.exchangeRate || 0).toFixed(4)} · not a live FX quote</span>
                </div>
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-slate-500 text-[10px] block">RECEIVING BANK REFERENCE (SUPPLIED)</span>
                  <span className="text-slate-300 font-bold break-all">{txDetails.manulifeConfirmId || 'Not supplied'}</span>
                </div>
                <div className="bg-slate-900 p-3.5 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-slate-500 text-[10px] block">LOCAL RECORD TIMESTAMP</span>
                  <span className="text-slate-300 font-bold break-all">{txDetails.timestamp || 'Not supplied'}</span>
                </div>
              </div>

              {txDetails.hmacSeal && (
                <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl font-mono text-[11px] space-y-1">
                  <span className="text-slate-500 block">HMAC VALUE PROVIDED IN LOCAL RECORD · NOT VERIFIED BY THIS VIEW</span>
                  <span className="text-slate-300 font-bold break-all">{txDetails.hmacSeal}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <button onClick={() => void copyPcrn()} disabled={!txDetails.lynxPcrn} className="w-full sm:w-auto px-4 py-2.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2">
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied PCRN' : 'Copy supplied PCRN'}</span>
              </button>
              <div className="flex items-center gap-2 text-[11px] text-amber-300">
                <FileCode className="w-4 h-4" />
                <span>pacs.008 generation requires explicit beneficiary and bank details; no defaults are inserted.</span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
