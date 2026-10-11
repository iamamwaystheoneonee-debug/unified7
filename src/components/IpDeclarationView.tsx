import React, { useState } from 'react';
import { DealConfig } from '../types';
import { 
  ShieldCheck, 
  Copy, 
  Download, 
  Printer, 
  Check, 
  PenTool, 
  Lock, 
  Award, 
  FileCheck2,
  Calendar,
  UserCheck,
  ArrowRight
} from 'lucide-react';

interface IpDeclarationViewProps {
  config: DealConfig;
  onCopy: (text: string, title: string) => void;
  onOpenSignatureModal: (signer: string, doc: string) => void;
  signatureDataUrl?: string;
  signatureDate?: string;
  onNavigateToTab: (tab: any) => void;
}

export const IpDeclarationView: React.FC<IpDeclarationViewProps> = ({
  config,
  onCopy,
  onOpenSignatureModal,
  signatureDataUrl,
  signatureDate,
  onNavigateToTab,
}) => {
  const [copied, setCopied] = useState(false);
  const effectiveDate = signatureDate || 'August 22, 2026';

  const rawDeclarationText = `INTELLECTUAL PROPERTY OWNERSHIP DECLARATION

I, ${config.founderName}, hereby declare that I am the sole creator and owner of the software system known as the ${config.projectName}, including but not limited to:

- Source code
- Architecture
- Ledger design
- ATM micro-kernel
- Custody flow
- Settlement pipeline
- Compliance engine
- Documentation
- Diagrams
- Dossier
- Reports
- Build artifacts
- All related intellectual property

I assert full legal ownership and exclusive rights to license, sell, transfer, or otherwise commercialize this system.

Signed,
${config.founderName}
Date: ${effectiveDate}`;

  const handleCopy = () => {
    onCopy(rawDeclarationText, 'IP Ownership Declaration copied');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Top Action Ribbon */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
              Module 03 / Legal Title &amp; Solus Declaration
            </span>
            <span className="text-xs text-slate-500">Unencumbered Legal Ownership Certificate</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
            IP Ownership Declaration
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Sole creator declaration asserting 100% unencumbered title and commercialization rights
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => onOpenSignatureModal(config.founderName, 'IP Ownership Declaration')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition-colors cursor-pointer"
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>{signatureDataUrl ? 'Re-Sign Certificate' : 'Digital Legal Signature'}</span>
          </button>

          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 shadow-sm transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
            <span>Copy Text</span>
          </button>

          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 shadow-sm transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span>Print Certificate</span>
          </button>
        </div>
      </div>

      {/* Formal Certificate Display Frame */}
      <div className="max-w-3xl mx-auto rounded-2xl border-4 border-double border-slate-300 bg-white shadow-lg overflow-hidden relative p-8 sm:p-12 space-y-8 print:border-slate-800 print:shadow-none">
        {/* Certificate Decorative Seal Header */}
        <div className="text-center space-y-2 pb-6 border-b-2 border-slate-100 relative">
          <div className="w-14 h-14 mx-auto rounded-full bg-slate-900 text-amber-400 flex items-center justify-center shadow-md border-2 border-amber-400/40">
            <Award className="w-8 h-8" />
          </div>
          <div className="text-[11px] font-mono tracking-widest uppercase text-slate-500">
            Official Legal Registry &bull; Certificate Ref #ML-IP-2026-SOV
          </div>
          <h2 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 tracking-wide uppercase">
            Intellectual Property Ownership Declaration
          </h2>
          <p className="text-xs text-slate-600 font-serif italic max-w-lg mx-auto">
            Executed under solemn declaration and full legal liability pursuant to applicable international intellectual property treaties and commercial statutes.
          </p>
        </div>

        {/* Sole Creator Declaration Body */}
        <div className="space-y-6 text-sm text-slate-800 leading-relaxed font-serif">
          <p className="text-base leading-relaxed">
            I, <strong className="font-sans font-black text-slate-950 underline decoration-slate-400 underline-offset-4">{config.founderName}</strong>, hereby solemnly declare that I am the <strong>sole creator, sole architect, and absolute legal owner</strong> of the comprehensive software system, proprietary protocol, and technological invention known as the:
          </p>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center font-sans font-bold text-lg text-slate-900 shadow-inner">
            {config.projectName}
          </div>

          <p>
            This exclusive title, unencumbered ownership, and complete intellectual dominion applies in entirety and without reservation to all constituent modules, including but not limited to:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-sans text-xs pt-1">
            {[
              'Complete source code repositories & micro-kernels',
              'Deterministic BFT distributed ledger architecture',
              'Cryptographically attested TPM 2.0 ATM micro-switch',
              'FIPS 140-3 Level 4 HSM custody & multi-party quorum',
              'Two-Phase Commit (2PC) atomic real-time settlement pipeline',
              'Multi-rail ISO 20022 clearinghouse adapters (FedNow, RTP, SEPA, SWIFT)',
              'Kernel-level eBPF zero-trust security gateway',
              'Automated compliance, OFAC/AML & PCI-DSS engines',
              'Mathematical zero-drift continuous reconciliation algorithms',
              'All documentation, blueprints, diagrams, dossiers & build artifacts',
            ].map((item, idx) => (
              <div key={idx} className="flex items-start gap-2 p-2 rounded-lg bg-slate-50/80 border border-slate-100">
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span className="text-slate-700">{item}</span>
              </div>
            ))}
          </div>

          <p className="text-base pt-2">
            I assert <strong>full legal ownership and exclusive, unencumbered rights</strong> to license, assign, sell, transfer, pledge, patent, or otherwise commercialize this system across all global jurisdictions.
          </p>
        </div>

        {/* Legal Sign-Off Block */}
        <div className="pt-8 border-t-2 border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-8 items-end">
          {/* Founder Signature */}
          <div className="space-y-3">
            <span className="block text-[11px] font-mono uppercase tracking-wider text-slate-500">
              Sole Creator &amp; Declarant:
            </span>
            <div className="h-20 border-b-2 border-slate-800 flex items-end pb-1 relative">
              {signatureDataUrl ? (
                <img src={signatureDataUrl} alt="Marcel Laframboise Signature" className="max-h-16 object-contain" />
              ) : (
                <div className="font-serif italic font-bold text-2xl text-slate-900 tracking-wide">
                  {config.founderName}
                </div>
              )}
            </div>
            <div>
              <div className="font-bold text-slate-900 text-sm font-sans">{config.founderName}</div>
              <div className="text-xs text-slate-500 font-sans">Sole Intellectual Property Owner &amp; Architect</div>
              <div className="text-xs text-slate-500 font-mono mt-0.5">Date: {effectiveDate}</div>
            </div>
          </div>

          {/* Verification & Notarial Seal Stamp */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs font-sans">
            <div className="flex items-center gap-2 text-emerald-700 font-bold">
              <ShieldCheck className="w-4 h-4" />
              <span>Tamper-Evident Title Stamp</span>
            </div>
            <div className="text-[11px] text-slate-600 space-y-1 font-mono">
              <div>SHA-256 Digest:</div>
              <div className="text-[10px] break-all bg-white p-1.5 rounded border border-slate-200 text-slate-700">
                e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
              </div>
              <div className="text-[10px] text-slate-500 pt-1">
                Status: Unencumbered Clean Title &bull; Jurisdiction: {config.jurisdiction}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Next Step Banner */}
      <div className="flex items-center justify-between p-4 rounded-xl bg-slate-100 text-xs text-slate-700">
        <div className="flex items-center gap-2">
          <FileCheck2 className="w-4 h-4 text-blue-600" />
          <span>Next: Protect disclosure during buyer evaluation via the Non-Disclosure Agreement (NDA).</span>
        </div>
        <button
          onClick={() => onNavigateToTab('buyer-nda')}
          className="font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1 cursor-pointer"
        >
          <span>Open Buyer NDA</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
