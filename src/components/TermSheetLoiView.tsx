import React, { useState } from 'react';
import { DealConfig } from '../types';
import { 
  FileCheck2, 
  Printer, 
  Download, 
  Copy, 
  Check, 
  ShieldCheck, 
  Lock, 
  Sliders, 
  DollarSign, 
  Calendar, 
  Building2, 
  CheckCircle2, 
  Sparkles,
  ArrowRight,
  PenTool,
  Zap,
  Mail,
  Send
} from 'lucide-react';

interface TermSheetLoiViewProps {
  config: DealConfig;
  onCopy: (text: string, title: string) => void;
  onShowToast: (type: 'success' | 'info' | 'error', title: string, message?: string) => void;
  onOpenSignatureModal?: (signer: string, doc: string) => void;
  founderSignatureUrl?: string;
  buyerSignatureUrl?: string;
  onNavigateToTab?: (tab: any) => void;
  isDealExecuted?: boolean;
  onExecuteDealWithBuyer?: () => void;
  onOpenExecutionModal?: () => void;
}

export const TermSheetLoiView: React.FC<TermSheetLoiViewProps> = ({
  config,
  onCopy,
  onShowToast,
  onOpenSignatureModal,
  founderSignatureUrl,
  buyerSignatureUrl,
  onNavigateToTab,
  isDealExecuted,
  onExecuteDealWithBuyer,
  onOpenExecutionModal,
}) => {
  const [purchasePrice, setPurchasePrice] = useState<number>(config.targetValuation);
  const [cashPercent, setCashPercent] = useState<number>(75);
  const [exclusivityDays, setExclusivityDays] = useState<number>(30); // Default to Fast Track
  const [escrowHoldbackPercent, setEscrowHoldbackPercent] = useState<number>(10);
  const [nonCompeteYears, setNonCompeteYears] = useState<number>(3);
  const [advisoryTermMonths, setAdvisoryTermMonths] = useState<number>(24);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const cashAmountUSD = purchasePrice * (cashPercent / 100);
  const equityEarnoutUSD = purchasePrice * ((100 - cashPercent) / 100);
  const escrowHoldbackUSD = purchasePrice * (escrowHoldbackPercent / 100);

  const handleApplyPreset = (price: number, cashPct: number, days: number, label: string) => {
    setPurchasePrice(price);
    setCashPercent(cashPct);
    setExclusivityDays(days);
    onShowToast('success', `${label} Activated`, `$${price}M Valuation • ${cashPct}% Cash ($${(price * (cashPct / 100)).toFixed(1)}M) • ${days}-Day Exclusivity`);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyText = (text: string, label: string) => {
    onCopy(text, `${label} copied to clipboard`);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleExportMarkdown = () => {
    const md = `# NON-BINDING LETTER OF INTENT & M&A TERM SHEET

**DATE:** ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
**TARGET ASSET:** ${config.projectName} (All IP, Source Code, Hardware & Rail Systems)
**SELLER / SOLE TITLEHOLDER:** ${config.founderName}
**PROSPECTIVE BUYER / ADVISOR:** ${config.buyerName}, ${config.buyerOrg}
**GOVERNING JURISDICTION:** ${config.jurisdiction}

---

### SUMMARY OF PROPOSED TERMS:
1. **Purchase Price:** $${purchasePrice},000,000.00 USD
2. **Cash at Closing:** $${(cashAmountUSD).toFixed(2)}M USD (${cashPercent}%)
3. **Rollover Equity / Milestone Earnout:** $${(equityEarnoutUSD).toFixed(2)}M USD (${100 - cashPercent}%)
4. **Indemnity Escrow Holdback:** $${(escrowHoldbackUSD).toFixed(2)}M USD (${escrowHoldbackPercent}%) for 12 months
5. **Exclusivity (No-Shop Period):** ${exclusivityDays} Calendar Days
6. **Key Executive Advisory Retention:** Marcel Laframboise retained as Chief Architecture Fellow for ${advisoryTermMonths} months ($350,000/yr compensation + performance bonus).
7. **Restrictive Covenants:** ${nonCompeteYears}-year non-competition in retail ATM switching & RTGS micro-kernel protocols.
8. **Definitive Agreement Target:** Within 45 calendar days of LOI execution.

---
**EXECUTION & ACKNOWLEDGEMENT:**
Seller: ${config.founderName} (Status: ${founderSignatureUrl ? 'EXECUTED & SEALED' : 'PENDING SIGNATURE'})
Buyer: ${config.buyerName}, ${config.buyerOrg} (Status: ${buyerSignatureUrl ? 'EXECUTED' : 'PENDING COUNTER-SIGNATURE'})`;

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sovereignty-term-sheet-loi-${purchasePrice}M.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    onShowToast('success', 'Term Sheet Exported', 'Downloaded complete Markdown agreement');
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* Top Banner Ribbon */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-100 text-rose-800 border border-rose-200">
              Module 14 / Transaction Execution
            </span>
            <span className="text-xs text-slate-500">M&amp;A Non-Binding Term Sheet &amp; LOI</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
            Letter of Intent &amp; Acquisition Term Sheet
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Formal transaction framework, consideration structure, governance covenants, and bilateral execution
          </p>
        </div>

        {/* Global Toolbar */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 shadow-sm transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>Export Markdown</span>
          </button>

          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 shadow-sm transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Print Legal Agreement</span>
          </button>
        </div>
      </div>

      {/* Fast-Track Execution Banner */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 border border-emerald-500/40 text-white shadow-lg space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-500/30 text-emerald-300 border border-emerald-400/40">
                  Accelerated Acquisition Route
                </span>
                <span className="text-xs text-slate-400">30-Day Exclusivity &bull; Expedited Wire Settlement</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight mt-1">
                Fast-Track Closing Pipeline &bull; Mr. Steve McLaughlin (FT Partners)
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 max-w-2xl">
                Pre-execute the Letter of Intent to trigger immediate 30-day confirmatory diligence and initiate closing wire instructions for Marcel Laframboise.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isDealExecuted ? (
              <button
                onClick={onOpenExecutionModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-slate-950" />
                <span>⚡ Deal Executed ($25M) &bull; View Protocol</span>
              </button>
            ) : (
              <button
                onClick={onExecuteDealWithBuyer}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
              >
                <Zap className="w-4 h-4 text-slate-950" />
                <span>⚡ Execute Deal with Steve McLaughlin</span>
              </button>
            )}

            {onNavigateToTab && (
              <button
                onClick={() => onNavigateToTab('ceo-email')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-slate-300" />
                <span>Dispatch Notice</span>
              </button>
            )}
          </div>
        </div>

        {/* Wire Settlement Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
            <span className="block text-[10px] uppercase font-bold text-slate-400">Closing Cash Wire</span>
            <strong className="text-emerald-400 font-mono text-sm sm:text-base font-bold">
              ${(cashAmountUSD).toFixed(2)}M USD
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
            <span className="block text-[10px] uppercase font-bold text-slate-400">Sole Beneficiary</span>
            <strong className="text-white font-medium truncate block">
              {config.founderName}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
            <span className="block text-[10px] uppercase font-bold text-slate-400">Settlement Rail</span>
            <strong className="text-blue-300 font-mono font-medium">
              Fedwire / Lynx RTGS
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
            <span className="block text-[10px] uppercase font-bold text-slate-400">Diligence Window</span>
            <strong className="text-amber-300 font-bold">
              {exclusivityDays} Calendar Days
            </strong>
          </div>
        </div>
      </div>

      {/* Interactive Deal Calibration Levers */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-slate-700" />
            <h3 className="font-bold text-slate-900 text-sm sm:text-base">
              Interactive Term Sheet Parameters
            </h3>
          </div>

          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">Presets:</span>
            <button
              onClick={() => handleApplyPreset(25, 75, 30, '⚡ Fast-Track 30-Day Deal')}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                purchasePrice === 25 && cashPercent === 75 && exclusivityDays === 30
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
              }`}
            >
              ⚡ Fast-Track ($25M / 30d)
            </button>
            <button
              onClick={() => handleApplyPreset(25, 85, 30, '⚡ Max Cash Fast-Close')}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                purchasePrice === 25 && cashPercent === 85 && exclusivityDays === 30
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              85% Cash ($21.25M)
            </button>
            <button
              onClick={() => handleApplyPreset(25, 75, 60, 'Standard Timeline')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                purchasePrice === 25 && cashPercent === 75 && exclusivityDays === 60
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Standard 60d
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          {/* Purchase Price */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex justify-between font-semibold text-slate-700">
              <span>Valuation Anchor:</span>
              <strong className="text-emerald-700 font-bold">${purchasePrice}M USD</strong>
            </div>
            <input
              type="range"
              min={15}
              max={50}
              step={1}
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>$15M Min</span>
              <span>$50M Max</span>
            </div>
          </div>

          {/* Cash Consideration Split */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex justify-between font-semibold text-slate-700">
              <span>Cash at Close:</span>
              <strong className="text-blue-700 font-bold">{cashPercent}% (${cashAmountUSD.toFixed(1)}M)</strong>
            </div>
            <input
              type="range"
              min={50}
              max={100}
              step={5}
              value={cashPercent}
              onChange={(e) => setCashPercent(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>50% Cash</span>
              <span>100% Cash</span>
            </div>
          </div>

          {/* Exclusivity Days */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex justify-between font-semibold text-slate-700">
              <span>Exclusivity Period:</span>
              <strong className="text-violet-700 font-bold">{exclusivityDays} Days</strong>
            </div>
            <select
              value={exclusivityDays}
              onChange={(e) => setExclusivityDays(Number(e.target.value))}
              className="w-full p-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
            >
              <option value={30}>30 Calendar Days (Fast Track)</option>
              <option value={45}>45 Calendar Days</option>
              <option value={60}>60 Calendar Days (Standard)</option>
              <option value={90}>90 Calendar Days (Extended)</option>
            </select>
          </div>

          {/* Escrow Holdback */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex justify-between font-semibold text-slate-700">
              <span>Indemnity Escrow:</span>
              <strong className="text-amber-700 font-bold">{escrowHoldbackPercent}% (${escrowHoldbackUSD.toFixed(1)}M)</strong>
            </div>
            <select
              value={escrowHoldbackPercent}
              onChange={(e) => setEscrowHoldbackPercent(Number(e.target.value))}
              className="w-full p-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
            >
              <option value={5}>5% Holdback (12 Mo)</option>
              <option value={10}>10% Holdback (12 Mo - Standard)</option>
              <option value={15}>15% Holdback (18 Mo)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Formal Legal Term Sheet Document Paper */}
      <div className="p-6 sm:p-10 rounded-2xl border border-slate-300 bg-white shadow-md text-slate-900 font-serif space-y-6">
        {/* Document Header */}
        <div className="text-center border-b border-slate-200 pb-6 space-y-1 font-sans">
          <div className="inline-block px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-slate-100 text-slate-700 border border-slate-200">
            CONFIDENTIAL &bull; NON-BINDING PRELIMINARY TERM SHEET
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight pt-2">
            ACQUISITION OF 100% OF SOVEREIGNTY UNIFIED FINANCE HUB
          </h2>
          <p className="text-xs text-slate-500 font-sans">
            Prepared for discussion between <strong>{config.founderName}</strong> (Sole Titleholder) and <strong>{config.buyerOrg}</strong>
          </p>
        </div>

        {/* Legal Recitals */}
        <div className="text-xs sm:text-sm text-slate-700 space-y-4 leading-relaxed font-sans">
          <p>
            This Non-Binding Term Sheet (&ldquo;Term Sheet&rdquo;) sets forth the principal terms and conditions under which <strong>{config.buyerOrg}</strong>, or an acquisition affiliate thereof (&ldquo;Buyer&rdquo;), proposes to acquire one hundred percent (100%) of all intellectual property, patent assets, source code micro-kernels, hardware inventory, and operating agreements comprising the <strong>{config.projectName}</strong> from <strong>{config.founderName}</strong> (&ldquo;Seller&rdquo;).
          </p>

          {/* Section 1: Consideration */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <h3 className="font-bold text-slate-900 text-xs sm:text-sm uppercase tracking-wider font-sans flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center">1</span>
              <span>Purchase Price &amp; Consideration Allocation</span>
            </h3>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-700 pl-1 font-sans">
              <li><strong>Total Enterprise Valuation:</strong> <strong>${purchasePrice},000,000.00 USD</strong> on a cash-free, debt-free basis.</li>
              <li><strong>Cash Consideration at Close:</strong> <strong>${(cashAmountUSD).toFixed(2)}M USD</strong> payable via immediate Fedwire / Lynx electronic wire transfer upon closing.</li>
              <li><strong>Rollover Equity / Milestone Earnout:</strong> <strong>${(equityEarnoutUSD).toFixed(2)}M USD</strong> subject to mutually agreed 12-month operational continuity milestones.</li>
              <li><strong>Indemnity Escrow:</strong> <strong>${(escrowHoldbackUSD).toFixed(2)}M USD</strong> (${escrowHoldbackPercent}%) held in third-party escrow for 12 months to satisfy standard representation and warranty claims.</li>
            </ul>
          </div>

          {/* Section 2: Assets Transferred */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <h3 className="font-bold text-slate-900 text-xs sm:text-sm uppercase tracking-wider font-sans flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center">2</span>
              <span>Scope of Transferred Assets &amp; Intellectual Property</span>
            </h3>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-700 pl-1 font-sans">
              <li>All registered and pending provisional patent applications (9 comprehensive technical claims).</li>
              <li>Full production Git repositories, ISO 8583 micro-kernel C/Rust codebases, eBPF security filter rules, and zero-drift 2PC coordinator source.</li>
              <li>Operational fleet of 42 physical Canadian ATM terminals with merchant location leases and active interchange contracts.</li>
              <li>Central bank RTGS adapters, SWIFT CBPR+ schemas, FedNow mTLS gateway, and Bank of Canada Lynx participant infrastructure.</li>
            </ul>
          </div>

          {/* Section 3: Founder Retention & Non-Compete */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <h3 className="font-bold text-slate-900 text-xs sm:text-sm uppercase tracking-wider font-sans flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center">3</span>
              <span>Executive Advisory &amp; Restrictive Covenants</span>
            </h3>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-700 pl-1 font-sans">
              <li><strong>Advisory Agreement:</strong> {config.founderName} shall enter into an executive advisory agreement for a term of <strong>{advisoryTermMonths} months</strong> post-close to oversee platform transition and scale banking integrations.</li>
              <li><strong>Non-Competition:</strong> Seller agrees to a <strong>{nonCompeteYears}-year</strong> non-competition covenant within retail ATM processing and RTGS clearinghouse routing in the United States and Canada.</li>
            </ul>
          </div>

          {/* Section 4: Exclusivity */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <h3 className="font-bold text-slate-900 text-xs sm:text-sm uppercase tracking-wider font-sans flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center">4</span>
              <span>Binding Exclusivity &amp; Diligence Period</span>
            </h3>
            <p className="text-xs text-slate-700 pl-1">
              Upon execution hereof, Seller agrees to grant Buyer an exclusive <strong>{exclusivityDays}-calendar-day</strong> &ldquo;no-shop&rdquo; period to complete confirmatory technical and legal due diligence and negotiate mutually definitive acquisition agreements.
            </p>
          </div>
        </div>

        {/* Bilateral Execution Seal Banner */}
        <div className={`p-4 rounded-xl border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-sans ${
          isDealExecuted 
            ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200' 
            : 'bg-slate-100 border-slate-300 text-slate-700'
        }`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
              isDealExecuted ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-slate-200 text-slate-700'
            }`}>
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <span className={isDealExecuted ? 'text-emerald-300' : 'text-slate-800'}>
                  {isDealExecuted ? 'Bilateral Execution Legally Stamped' : 'Bilateral Execution Pending'}
                </span>
                {isDealExecuted && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500 text-slate-950">
                    Dual Signed
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                {isDealExecuted 
                  ? 'Both Marcel Laframboise (Seller) and Steve McLaughlin (Buyer, FT Partners) have executed this binding agreement.'
                  : 'Execute with Steve McLaughlin to lock in the 30-day fast-track closing window and wire settlement protocol.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isDealExecuted ? (
              <button
                onClick={onOpenExecutionModal}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all cursor-pointer shadow-md"
              >
                View Execution Certificate &amp; Wire
              </button>
            ) : (
              <button
                onClick={onExecuteDealWithBuyer}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition-all cursor-pointer shadow-md flex items-center gap-1.5"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>⚡ Execute Agreement Now</span>
              </button>
            )}
          </div>
        </div>

        {/* Digital Signature Blocks */}
        <div className="pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 font-sans">
          {/* Seller / Founder Signature */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Seller Execution (Sole Titleholder)
              </span>
              {founderSignatureUrl && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3 h-3" /> Legally Executed
                </span>
              )}
            </div>

            <div className="h-20 bg-white rounded-lg border border-slate-300 flex items-center justify-center overflow-hidden p-2">
              {founderSignatureUrl ? (
                <img src={founderSignatureUrl} alt="Founder Signature" className="max-h-full object-contain" />
              ) : (
                <span className="text-xs text-slate-400 italic">Signature pending</span>
              )}
            </div>

            <div className="text-xs text-slate-700">
              <strong className="block text-slate-900">{config.founderName}</strong>
              <span className="text-[11px] text-slate-500">Sole Creator &amp; Titleholder, {config.projectName}</span>
            </div>

            {onOpenSignatureModal && (
              <button
                onClick={() => onOpenSignatureModal(config.founderName, 'M&A Letter of Intent (LOI)')}
                className="w-full py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>{founderSignatureUrl ? 'Re-Sign Agreement' : 'Sign Term Sheet as Seller'}</span>
              </button>
            )}
          </div>

          {/* Buyer / Advisor Signature */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Buyer / Lead Advisor Execution
              </span>
              {buyerSignatureUrl && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3 h-3" /> Counter-Signed
                </span>
              )}
            </div>

            <div className="h-20 bg-white rounded-lg border border-slate-300 flex items-center justify-center overflow-hidden p-2">
              {buyerSignatureUrl ? (
                <img src={buyerSignatureUrl} alt="Buyer Signature" className="max-h-full object-contain" />
              ) : (
                <span className="text-xs text-slate-400 italic">Counter-party signature pending</span>
              )}
            </div>

            <div className="text-xs text-slate-700">
              <strong className="block text-slate-900">{config.buyerName}</strong>
              <span className="text-[11px] text-slate-500">{config.buyerOrg}</span>
            </div>

            {onOpenSignatureModal && (
              <button
                onClick={() => onOpenSignatureModal(config.buyerName, 'M&A Letter of Intent (LOI)')}
                className="w-full py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>{buyerSignatureUrl ? 'Re-Sign as Buyer' : 'Sign Term Sheet as Buyer'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
