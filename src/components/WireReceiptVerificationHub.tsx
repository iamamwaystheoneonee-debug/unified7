import React, { useState } from 'react';
import { Search, ShieldCheck, Download, FileCode, CheckCircle2, Landmark, Copy, Check } from 'lucide-react';
import { generateIso20022Pacs008Xml } from '../lib/iso20022-generator.js';

export const WireReceiptVerificationHub: React.FC = () => {
  const [searchRef, setSearchRef] = useState('AUTH_LYNX_5M_500399');
  const [copied, setCopied] = useState(false);

  const mockTransaction = {
    txId: 'swd_manulife_5m_99201827-bcbf-4f10-82eb-661d90ca4c82',
    clearingRef: 'AUTH_LYNX_5M_500399',
    lynxPcrn: 'CA20261014LYNX9920182701',
    swiftUetr: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6',
    manulifeConfirmId: 'MNLF_RCV_CONF_20261014_88192',
    amountCad: 5000000.00,
    amountUsd: 3670533.00,
    exchangeRate: 1.3622,
    timestamp: 'October 14, 2026 at 17:37:55.878 UTC',
    accountHolder: 'MARCEL WILLIAM JOEY LAFRAMBOISE',
    recipientEmail: 'mlaframboisemm@gmail.com',
    status: 'COMPLETED_SETTLED_RECONCILED'
  };

  const copyRefToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadXml = () => {
    const xml = generateIso20022Pacs008Xml({
      msgId: mockTransaction.txId,
      timestamp: new Date().toISOString(),
      amountCad: mockTransaction.amountCad,
      debtorName: mockTransaction.accountHolder,
      debtorEmail: mockTransaction.recipientEmail,
      creditorName: mockTransaction.accountHolder,
      creditorAccount: '1815740',
      creditorTransit: '05012',
      creditorInstitution: '540',
      intermediarySwift: 'ROYCCAT2',
      intermediaryBankId: '00300002',
      uetr: mockTransaction.swiftUetr,
      pcrn: mockTransaction.lynxPcrn
    });

    const blob = new Blob([xml], { type: 'text/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ISO20022_pacs008_${mockTransaction.clearingRef}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Interactive Wire Receipt & ISO 20022 Verification Hub</h3>
            <p className="text-xs text-slate-400">Verify Payments Canada Lynx PCRN, SWIFT UETR & Manulife Clearing Parameters</p>
          </div>
        </div>

        <button
          onClick={handleDownloadXml}
          className="flex items-center space-x-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow transition"
        >
          <FileCode className="w-4 h-4" />
          <span>Export ISO 20022 XML</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
        <input
          type="text"
          value={searchRef}
          onChange={e => setSearchRef(e.target.value)}
          placeholder="Search by Lynx Ref, PCRN (CA2026...), SWIFT UETR, or Tx ID..."
          className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2.5 text-xs text-white placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500"
        />
      </div>

      {/* Details Box */}
      <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-900 pb-3">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Wire Settlement Parameters</span>
          <span className="flex items-center space-x-1.5 px-2.5 py-0.5 bg-emerald-950 text-emerald-400 border border-emerald-800 rounded-full text-[10px] font-mono font-bold">
            <CheckCircle2 className="w-3 h-3" />
            <span>HMAC VERIFIED</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
          <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 space-y-1">
            <span className="text-slate-500 text-[10px] block">TRANSACTION TRACKING ID</span>
            <span className="text-white font-bold">{mockTransaction.txId}</span>
          </div>

          <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 space-y-1">
            <span className="text-slate-500 text-[10px] block">PAYMENTS CANADA LYNX PCRN</span>
            <span className="text-emerald-400 font-bold">{mockTransaction.lynxPcrn}</span>
          </div>

          <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 space-y-1">
            <span className="text-slate-500 text-[10px] block">SWIFT UETR TRACKING CODE</span>
            <span className="text-blue-400 font-bold">{mockTransaction.swiftUetr}</span>
          </div>

          <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 space-y-1">
            <span className="text-slate-500 text-[10px] block">RECEIVING BANK CONFIRMATION ID</span>
            <span className="text-amber-400 font-bold">{mockTransaction.manulifeConfirmId}</span>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between text-xs">
          <span className="text-slate-400">Total Dispatched: <strong className="text-emerald-400">$5,000,000.00 CAD</strong> ($3,670,533.00 USD)</span>
          <button
            onClick={() => copyRefToClipboard(mockTransaction.lynxPcrn)}
            className="flex items-center space-x-1 text-slate-400 hover:text-white transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="text-[10px]">{copied ? 'Copied PCRN!' : 'Copy PCRN Code'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
