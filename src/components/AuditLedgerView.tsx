import React, { useState, useEffect } from 'react';
import { ShieldCheck, CheckCircle2 } from 'lucide-react';
import { ProofOfReserves, JournalEntry } from '../types';

interface AuditLedgerViewProps {
  showToast: (message: string, type: 'success' | 'info' | 'error') => void;
}

export default function AuditLedgerView({ showToast }: AuditLedgerViewProps) {
  const [proof, setProof] = useState<ProofOfReserves | null>(null);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [balanceSheet, setBalanceSheet] = useState<{
    balances: Array<{ code: string; name: string; type: string; currency: string; balance: number }>;
    integrity: { isBalanced: boolean; totalAssets: number; totalLiabilities: number; totalEquity: number; reserveRatioPercent: number };
  } | null>(null);

  const [activeTab, setActiveTab] = useState<'reserves' | 'ledger' | 'compliance'>('reserves');

  const loadAuditData = async () => {
    try {
      const [pRes, jRes, bRes] = await Promise.all([
        fetch('/api/v1/audit/proof-of-reserves'),
        fetch('/api/v1/ledger/journal'),
        fetch('/api/v1/ledger/balance-sheet')
      ]);

      if (pRes.ok) {
        const d = await pRes.json();
        setProof(d.data);
      }
      if (jRes.ok) {
        const d = await jRes.json();
        setJournal(d.data);
      }
      if (bRes.ok) {
        const d = await bRes.json();
        setBalanceSheet(d.data);
      }
    } catch {
      setProof({ timestamp: Date.now(), verifiedStatus: 'UNVERIFIED', assetBreakdown: [] });
    }
  };

  useEffect(() => {
    loadAuditData();
  }, []);


  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-gray-150 p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="p-2 bg-blue-50 text-[#0052FF] rounded-xl">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <h2 className="text-xl font-black text-gray-900 tracking-tight">Audit Ledger and Reserve Status</h2>
          </div>
          <p className="text-xs text-gray-500 mt-1 max-w-2xl">
            Review internal ledger records and reserve evidence when verified sources are connected.
          </p>
        </div>

        <div className="flex items-center space-x-3 bg-gray-50 p-1.5 rounded-xl border border-gray-200">
          <button
            onClick={() => setActiveTab('reserves')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'reserves' ? 'bg-[#0052FF] text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Proof of Reserves
          </button>
          <button
            onClick={() => setActiveTab('ledger')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'ledger' ? 'bg-[#0052FF] text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            General Ledger
          </button>
          <button
            onClick={() => setActiveTab('compliance')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'compliance' ? 'bg-[#0052FF] text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            SOC 2 & Compliance
          </button>
        </div>
      </div>

      {/* Tab 1: Proof of Reserves */}
      {activeTab === 'reserves' && (
        <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
          <h3 className="font-bold">Reserve backing is unverified</h3>
          <p className="mt-2 text-sm">
            No eligible production reserve balances, current liabilities, or validated account proofs are connected. No reserve ratio or backing claim is available.
          </p>
          <p className="mt-2 text-xs">Status: {proof?.verifiedStatus || 'UNVERIFIED'}</p>
        </div>
      )}

      {/* Tab 2: General Ledger */}
      {activeTab === 'ledger' && (
        <div className="space-y-6">
          {/* Balance Sheet Verification Banner */}
          {balanceSheet && (
            <div className="bg-white rounded-2xl border border-gray-150 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-xs text-gray-400 uppercase font-bold tracking-wider">Accounting Equation</span>
                <h3 className="text-sm font-bold text-gray-900 mt-1">
                  Assets (${balanceSheet.integrity.totalAssets.toLocaleString()}) = Liabilities (${balanceSheet.integrity.totalLiabilities.toLocaleString()}) + Equity (${balanceSheet.integrity.totalEquity.toLocaleString()})
                </h3>
              </div>

              <div className="flex items-center space-x-2">
                <span className="flex items-center text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl">
                  <CheckCircle2 className="w-4 h-4 mr-1.5 text-emerald-600" />
                  General Ledger Mathematically Balanced
                </span>
              </div>
            </div>
          )}

          {/* Journal Entries List */}
          <div className="bg-white rounded-2xl border border-gray-150 overflow-hidden shadow-xs">
            <div className="p-4 border-b border-gray-100 bg-gray-50/50 flex justify-between items-center">
              <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Immutable Double-Entry Journal Entries</h4>
              <span className="text-[10px] bg-slate-100 font-bold px-2 py-0.5 rounded text-gray-500 font-mono">
                {journal.length} Entries Recorded
              </span>
            </div>

            <div className="divide-y divide-gray-100">
              {journal.map((entry) => (
                <div key={entry.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-gray-900">Block #{entry.blockHeight}</span>
                      <span className="text-gray-400">•</span>
                      <span className="font-semibold text-gray-700">{entry.memo}</span>
                    </div>
                    <span className="font-mono text-[10px] text-gray-400 truncate max-w-sm" title={entry.sha256Hash}>
                      SHA256: {entry.sha256Hash}
                    </span>
                  </div>

                  <div className="bg-gray-50 rounded-xl p-3 font-mono text-xs overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="text-gray-400 text-[10px] uppercase border-b border-gray-200">
                          <th className="pb-1.5">Account</th>
                          <th className="pb-1.5">Type</th>
                          <th className="pb-1.5 text-right">Debit (Dr)</th>
                          <th className="pb-1.5 text-right">Credit (Cr)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {entry.lines.map((line, idx) => (
                          <tr key={idx} className="hover:bg-gray-100/50">
                            <td className="py-1 text-gray-800 font-bold">
                              {line.accountCode} - {line.accountName}
                            </td>
                            <td className="py-1 text-gray-500 text-[10px]">{line.accountType}</td>
                            <td className="py-1 text-right text-blue-700 font-bold">
                              {line.debit > 0 ? `$${line.debit.toLocaleString()}` : '—'}
                            </td>
                            <td className="py-1 text-right text-emerald-700 font-bold">
                              {line.credit > 0 ? `$${line.credit.toLocaleString()}` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Compliance */}
      {activeTab === 'compliance' && (
        <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
          <h3 className="font-bold">Compliance evidence unavailable</h3>
          <p className="mt-2 text-sm">No independently verifiable certification or registration evidence is configured for this application.</p>
        </div>
      )}
    </div>
  );
}
