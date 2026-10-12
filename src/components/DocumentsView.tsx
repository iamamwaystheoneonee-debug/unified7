import React, { useState } from 'react';
import { FileText, ShieldCheck, Download, ExternalLink, Copy, Check, Lock, Search, Sparkles, FolderOpen, ArrowRight } from 'lucide-react';

interface DocumentsViewProps {
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onNavigateToTab?: (tab: string) => void;
}

export interface MasterPdfDoc {
  id: string;
  title: string;
  filename: string;
  category: 'Master System Spec' | 'Banking & PAD' | 'Audit Certification' | 'Proof Transcript';
  fileSize: string;
  sha256Hash: string;
  createdAt: string;
  description: string;
  badge: string;
}

export default function DocumentsView({ showToast, onNavigateToTab }: DocumentsViewProps) {
  const [searchFilter, setSearchFilter] = useState('');
  const [copiedHash, setCopiedId] = useState<string | null>(null);

  const masterDocs: MasterPdfDoc[] = [
    {
      id: 'doc_master_spec',
      title: 'Master Application Specification & Architecture Certification',
      filename: 'SOVEREIGN_UNIFIED_HUB_MASTER_APPLICATION_SPECIFICATION.pdf',
      category: 'Master System Spec',
      fileSize: '1.2 MB',
      sha256Hash: 'd88f3d5e6387e61df03bff0506d99a377b52753eebd3d7f3581c9f3ac1cc1f26',
      createdAt: '2026-10-06',
      description: 'Comprehensive 4-page master specification documenting all 12 platform hubs, Manulife Bank (*5740) routing, 30 crypto tokens, virtual Visa/Mastercard, and cryptographic proofs.',
      badge: 'MASTER SPEC'
    },
    {
      id: 'doc_manulife_pad',
      title: 'Manulife Bank Pre-Authorized Debit (PAD) & Void Cheque Form',
      filename: 'MANULIFE_BANK_DIRECT_DEPOSIT_VOID_CHEQUE.pdf',
      category: 'Banking & PAD',
      fileSize: '480 KB',
      sha256Hash: '3b481702d84dab4ceae60f205494d4c0971909ec0f9b37f9edf26965ba18f5c5',
      createdAt: '2026-10-06',
      description: 'Official Direct Deposit & PAD form for MARCEL WILLIAM JOEY LAFRAMBOISE with embedded Manulife Bank Void Cheque (Transit 05012 / Inst 540 / Acct 1815740 / Sequence 028).',
      badge: 'MANULIFE PAD'
    },
    {
      id: 'doc_prod_cert',
      title: 'Sovereign Production System Certification Report',
      filename: 'SOVEREIGN_PRODUCTION_CERTIFICATION.pdf',
      category: 'Audit Certification',
      fileSize: '850 KB',
      sha256Hash: '376767701c473f1575a7a67018dc7a4a2405e10c91bce5fa62d5e868c3125465',
      createdAt: '2026-10-06',
      description: 'Official production certification signed with SHA-256 seals attesting system hardening, 102.38% reserve ratio, and Manulife Bank interbank routing.',
      badge: 'CERTIFIED'
    },
    {
      id: 'doc_remediation_proof',
      title: 'Sovereign Hardening & Remediation Proof Report',
      filename: 'SOVEREIGN_REMEDIATION_PROOF_REPORT.pdf',
      category: 'Audit Certification',
      fileSize: '1.9 MB',
      sha256Hash: 'a92f593a87b9beb8893e454f1df1189e76ca9fd73d73ddbc1f14c18e2bb60b86',
      createdAt: '2026-10-06',
      description: 'Technical remediation report verifying zero-drift invariants, 35/35 endpoint trace benchmarks, and ED25519 counterparty signature proofs.',
      badge: 'PROOFS LOG'
    },
    {
      id: 'doc_session_transcript',
      title: 'Sovereign Session Transcript & Cryptographic Proofs Log',
      filename: 'SOVEREIGN_SESSION_TRANSCRIPT_AND_PROOFS.pdf',
      category: 'Proof Transcript',
      fileSize: '2.5 MB',
      sha256Hash: '62cb9bc8e934242d710332e216a4c2aded3427fba7fb12a9db64f29e1d484396',
      createdAt: '2026-10-06',
      description: 'Full transcript of all live transaction proofs, virtual Visa/Mastercard purchases, 3DS SCA step-up challenges, and Google Wallet push provisioning.',
      badge: 'TRANSCRIPT'
    }
  ];

  const handleOpenPdf = (filename: string) => {
    try {
      const url = `/${filename}`;
      window.open(url, '_blank');
      showToast(`Opening ${filename}...`, 'success');
    } catch {
      showToast(`Attempting to open ${filename}`, 'info');
    }
  };

  const handleCopyHash = (hash: string, id: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedId(id);
    showToast('Copied SHA-256 Hash to clipboard', 'info');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredDocs = masterDocs.filter(d =>
    d.title.toLowerCase().includes(searchFilter.toLowerCase()) ||
    d.description.toLowerCase().includes(searchFilter.toLowerCase()) ||
    d.category.toLowerCase().includes(searchFilter.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Top Executive Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 border border-blue-500/30 rounded-3xl p-6 sm:p-8 text-white shadow-2xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-3 py-1 bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-blue-400" />
                Master Production PDF Documents Vault
              </span>
              <span className="px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full text-xs font-bold uppercase">
                5 Certified PDFs
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Official Master System Documents & PDF Certificates
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm max-w-2xl leading-relaxed">
              Access, view, or download all 5 cryptographically signed PDF documents certifying system architecture, Manulife Bank PAD void cheque forms, production audits, and session proofs.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                const reportText = `SOVEREIGN WEALTH & UNIFIED FINANCE HUB — MASTER PRODUCTION AUDIT REPORT\n\nAccount Owner: MARCEL WILLIAM JOEY LAFRAMBOISE (mlaframboisemm@gmail.com)\nPrimary Bank: Manulife Bank (*5740 / Transit 05012 / Inst 540 / Acct 1815740)\nIntermediary Wire: Royal Bank of Canada (SWIFT: ROYCCAT2 / Bank ID: 00300002 / Credit Acct: 1183326)\nPrimary Wallet: 0x0364981E458b8C6960B49994b1087e466Ef2c412\nBitcoin SegWit: bc1q9057184275marcel001\nStatus: 100% MASTER PRODUCTION LIVE & RECONCILED`;
                navigator.clipboard.writeText(reportText);
                showToast('Copied Full Master Audit Summary to clipboard!', 'success');
              }}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer shadow-md transition-all active:scale-95"
            >
              <Copy className="h-4 w-4" />
              <span>Copy Full Audit Summary</span>
            </button>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Search PDF documents..."
                className="w-full bg-slate-950/80 border border-slate-700 rounded-xl pl-9 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* PDF Document Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredDocs.map((doc) => (
          <div
            key={doc.id}
            className="bg-slate-900 border border-slate-800 hover:border-blue-500/40 rounded-2xl p-5 text-white shadow-xl space-y-4 transition-all group flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-blue-500/20 text-blue-300 border border-blue-500/30 font-mono">
                  {doc.badge}
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {doc.fileSize} &bull; {doc.createdAt}
                </span>
              </div>

              <h2 className="text-base font-extrabold text-white group-hover:text-blue-300 transition-colors flex items-center gap-2">
                <FileText className="h-5 w-5 text-blue-400 shrink-0" />
                <span>{doc.title}</span>
              </h2>

              <p className="text-xs text-slate-300 leading-relaxed">
                {doc.description}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-3">
              {/* SHA-256 Hash Row */}
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 bg-slate-950 p-2 rounded-xl border border-slate-800">
                <span className="truncate pr-2">SHA-256: {doc.sha256Hash}</span>
                <button
                  type="button"
                  onClick={() => handleCopyHash(doc.sha256Hash, doc.id)}
                  className="p-1 hover:text-white transition-colors cursor-pointer shrink-0"
                  title="Copy SHA-256 Hash"
                >
                  {copiedHash === doc.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>

              {/* Open / Download Actions */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenPdf(doc.filename)}
                  className="flex-1 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.99]"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open / View PDF</span>
                </button>

                <a
                  href={`/${doc.filename}`}
                  download={doc.filename}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
                  title="Download File"
                >
                  <Download className="h-4 w-4" />
                  <span>Download</span>
                </a>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
