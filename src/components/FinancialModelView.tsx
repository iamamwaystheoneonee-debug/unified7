import React, { useState } from 'react';
import { DealConfig } from '../types';
import { 
  TrendingUp, 
  DollarSign, 
  BarChart3, 
  PieChart, 
  Layers, 
  ShieldCheck, 
  Download, 
  Copy, 
  Check, 
  Calculator, 
  Building2, 
  Zap, 
  RefreshCw,
  Sparkles,
  ArrowRight,
  Sliders,
  CheckCircle2
} from 'lucide-react';

interface FinancialModelViewProps {
  config: DealConfig;
  onCopy: (text: string, title: string) => void;
  onShowToast: (type: 'success' | 'info' | 'error', title: string, message?: string) => void;
  onNavigateToTab?: (tab: any) => void;
}

export const FinancialModelView: React.FC<FinancialModelViewProps> = ({
  config,
  onCopy,
  onShowToast,
  onNavigateToTab,
}) => {
  // Interactive model assumptions
  const [targetValuation, setTargetValuation] = useState<number>(config.targetValuation);
  const [terminalCount, setTerminalCount] = useState<number>(42);
  const [dailyTxPerTerminal, setDailyTxPerTerminal] = useState<number>(320);
  const [surchargeFee, setSurchargeFee] = useState<number>(3.25);
  const [cashReserveYieldRate, setCashReserveYieldRate] = useState<number>(4.75); // % Fed/Lynx
  const [settlementTxVolumeDaily, setSettlementTxVolumeDaily] = useState<number>(2500000); // 2.5M daily rail msgs
  const [settlementFeePerTx, setSettlementFeePerTx] = useState<number>(0.0025); // $0.0025/tx
  const [cashPortionPercent, setCashPortionPercent] = useState<number>(70); // 70% cash, 30% stock/earnout
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Calculations
  // 1. ATM Fleet Annual Revenue
  const annualAtmTx = terminalCount * dailyTxPerTerminal * 365;
  const annualAtmRevenue = annualAtmTx * surchargeFee; // e.g. 42 * 320 * 365 * 3.25 = $15,932,160 / 3.7 = ~ $4,000,000 depending on split
  const netAtmInterchangeRevenue = annualAtmTx * (surchargeFee * 0.85); // 85% net after merchant share

  // 2. Real-Time Rail Clearing Fee
  const annualRailRevenue = settlementTxVolumeDaily * 365 * settlementFeePerTx;

  // 3. Central Bank Treasury Yield on $22.32M Cash Float & Reserves
  const totalCashReservesUSD = 22323000;
  const annualTreasuryYield = totalCashReservesUSD * (cashReserveYieldRate / 100);

  // 4. Enterprise Core Micro-Kernel Software Licensing
  const enterpriseLicenseRevenue = 2450000; // $2.45M annual ARR

  // Total Pro-Forma Revenue
  const totalAnnualRevenue = netAtmInterchangeRevenue + annualRailRevenue + annualTreasuryYield + enterpriseLicenseRevenue;

  // Cost Structure & OPEX
  const hostingAndInfraOpex = 320000; // eBPF edge nodes, AWS Nitro enclaves
  const cashInTransitArmoredOpex = terminalCount * 850 * 12; // Brink's / Garda cash handling
  const complianceAndInsuranceOpex = 450000; // AML, cyber surety, Lloyd's vault insurance
  const engineeringAndDevOpex = 820000; // Core maintenance
  const totalOpex = hostingAndInfraOpex + cashInTransitArmoredOpex + complianceAndInsuranceOpex + engineeringAndDevOpex;

  const ebitda = totalAnnualRevenue - totalOpex;
  const ebitdaMargin = (ebitda / totalAnnualRevenue) * 100;
  const grossMargin = ((totalAnnualRevenue - (hostingAndInfraOpex + cashInTransitArmoredOpex)) / totalAnnualRevenue) * 100;

  // Acquisition Metrics
  const evToRevenueMultiple = targetValuation / (totalAnnualRevenue / 1000000);
  const evToEbitdaMultiple = targetValuation / (ebitda / 1000000);
  const paybackPeriodYears = (targetValuation * 1000000) / ebitda;

  // Deal Consideration Split
  const cashAtCloseUSD = (targetValuation * 1000000) * (cashPortionPercent / 100);
  const earnoutOrEquityUSD = (targetValuation * 1000000) * ((100 - cashPortionPercent) / 100);

  // Comps Benchmarks
  const comps = [
    { target: 'Cardtronics (ATM Core)', acquirer: 'NCR Corporation', dealSize: '$2.50 Billion', evRev: '3.8x', evEbitda: '10.2x' },
    { target: 'Bridge (Stablecoin Rail)', acquirer: 'Stripe, Inc.', dealSize: '$1.10 Billion', evRev: '14.2x', evEbitda: 'N/A' },
    { target: 'First Data (Clearing)', acquirer: 'Fiserv', dealSize: '$22.0 Billion', evRev: '4.1x', evEbitda: '11.5x' },
    { target: 'Phoenix Software', acquirer: 'Diebold Nixdorf', dealSize: '$480 Million', evRev: '3.4x', evEbitda: '8.9x' },
    { target: 'Sovereignty Hub', acquirer: 'Target Acquirer', dealSize: `$${targetValuation}M USD`, evRev: `${evToRevenueMultiple.toFixed(1)}x`, evEbitda: `${evToEbitdaMultiple.toFixed(1)}x` },
  ];

  const handleCopySummary = () => {
    const text = `SOVEREIGNTY UNIFIED FINANCE HUB — PRO-FORMA FINANCIAL SUMMARY
Target Valuation: $${targetValuation}M USD
Annual Consolidated Revenue: $${(totalAnnualRevenue / 1000000).toFixed(2)}M USD
EBITDA: $${(ebitda / 1000000).toFixed(2)}M USD (${ebitdaMargin.toFixed(1)}% margin)
Implied EV/Revenue Multiple: ${evToRevenueMultiple.toFixed(1)}x
Implied EV/EBITDA Multiple: ${evToEbitdaMultiple.toFixed(1)}x
Acquirer Payback Period: ${paybackPeriodYears.toFixed(1)} Years
Breakdown:
- ATM Fleet Interchange (42 Terminals): $${(netAtmInterchangeRevenue / 1000000).toFixed(2)}M/yr
- Real-Time Multi-Rail Settlement: $${(annualRailRevenue / 1000000).toFixed(2)}M/yr
- Central Bank Reserve Yield: $${(annualTreasuryYield / 1000000).toFixed(2)}M/yr
- Enterprise Core Licensing: $${(enterpriseLicenseRevenue / 1000000).toFixed(2)}M/yr
Total Verified Vault Reserves: $31,850,000.00 USD`;

    onCopy(text, 'Financial Summary Copied');
    setCopiedKey('summary');
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleExportCsv = () => {
    const rows = [
      ['Metric', 'Value', 'Unit / Frequency'],
      ['Target Valuation', targetValuation, 'Millions USD'],
      ['Active ATM Terminals', terminalCount, 'Units Deployed'],
      ['ATM Daily Transactions / Unit', dailyTxPerTerminal, 'Transactions / day'],
      ['ATM Interchange Surcharge Fee', surchargeFee, 'USD / withdrawal'],
      ['Net ATM Annual Revenue', netAtmInterchangeRevenue.toFixed(2), 'USD / year'],
      ['Real-Time Rail Settlement Daily Volume', settlementTxVolumeDaily, 'Messages / day'],
      ['Real-Time Rail Settlement Annual Revenue', annualRailRevenue.toFixed(2), 'USD / year'],
      ['Central Bank Float Yield Rate', cashReserveYieldRate, '% APY'],
      ['Treasury Reserve Yield Annual Revenue', annualTreasuryYield.toFixed(2), 'USD / year'],
      ['Enterprise Core Licensing', enterpriseLicenseRevenue.toFixed(2), 'USD / year'],
      ['TOTAL CONSOLIDATED ANNUAL REVENUE', totalAnnualRevenue.toFixed(2), 'USD / year'],
      ['Total Annual Operating Expenses (OPEX)', totalOpex.toFixed(2), 'USD / year'],
      ['PRO-FORMA ANNUAL EBITDA', ebitda.toFixed(2), 'USD / year'],
      ['EBITDA Margin', ebitdaMargin.toFixed(2), '%'],
      ['EV / Revenue Multiple', evToRevenueMultiple.toFixed(2), 'x'],
      ['EV / EBITDA Multiple', evToEbitdaMultiple.toFixed(2), 'x'],
      ['Acquirer Payback Horizon', paybackPeriodYears.toFixed(2), 'Years'],
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(e => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `sovereignty-financial-model-${targetValuation}M.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    onShowToast('success', 'Financial Model CSV Exported', 'Model ready for analyst spreadsheet analysis');
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* Top Banner Ribbon */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200">
              Module 12 / Pro-Forma Economics
            </span>
            <span className="text-xs text-slate-500">M&amp;A Valuation &amp; DCF Engine</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
            M&amp;A Financial Model &amp; Valuation
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Dynamic cash flow projections, transaction multiples, and acquirer payback horizons for {config.projectName}
          </p>
        </div>

        {/* Global Toolbar */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 shadow-sm transition-colors cursor-pointer"
          >
            {copiedKey === 'summary' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
            <span>Copy Brief</span>
          </button>

          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Model CSV</span>
          </button>
        </div>
      </div>

      {/* Top 4 KPI Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Annual Run-Rate Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
            ${(totalAnnualRevenue / 1000000).toFixed(2)}M
          </div>
          <div className="text-[11px] text-emerald-600 font-semibold mt-0.5 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> 4 Diversified Inflow Streams
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Pro-Forma EBITDA</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-blue-700 mt-1">
            ${(ebitda / 1000000).toFixed(2)}M
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5">
            <strong>{ebitdaMargin.toFixed(1)}%</strong> Operating Margin
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Implied Valuation Multiple</span>
            <BarChart3 className="w-4 h-4 text-violet-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-violet-700 mt-1">
            {evToRevenueMultiple.toFixed(1)}x
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            EV/EBITDA: <strong>{evToEbitdaMultiple.toFixed(1)}x</strong>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Acquirer Payback Horizon</span>
            <Zap className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-amber-700 mt-1">
            {paybackPeriodYears.toFixed(1)} Yrs
          </div>
          <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">
            Rapid Cash-on-Cash Return
          </div>
        </div>
      </div>

      {/* Interactive Controls & Calibration Bar */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-slate-700" />
            <h3 className="font-bold text-slate-900 text-sm sm:text-base">
              Interactive Valuation &amp; Operational Levers
            </h3>
          </div>
          <button
            onClick={() => {
              setTargetValuation(25);
              setTerminalCount(42);
              setDailyTxPerTerminal(320);
              setSurchargeFee(3.25);
              setCashReserveYieldRate(4.75);
              setSettlementTxVolumeDaily(2500000);
            }}
            className="text-[11px] text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Reset Baseline</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 text-xs">
          {/* Target Valuation Slider */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between font-semibold">
              <span className="text-slate-700">Target M&amp;A Valuation:</span>
              <span className="text-emerald-700 font-bold text-sm">${targetValuation}M USD</span>
            </div>
            <input
              type="range"
              min={15}
              max={50}
              step={1}
              value={targetValuation}
              onChange={(e) => setTargetValuation(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>$15M Min</span>
              <span>$25M Target</span>
              <span>$50M Max</span>
            </div>
          </div>

          {/* ATM Terminal Fleet Count Slider */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between font-semibold">
              <span className="text-slate-700">Deployed ATM Terminals:</span>
              <span className="text-slate-900 font-bold text-sm">{terminalCount} Units</span>
            </div>
            <input
              type="range"
              min={20}
              max={150}
              step={1}
              value={terminalCount}
              onChange={(e) => setTerminalCount(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>20 Units</span>
              <span>42 Active</span>
              <span>150 Scaled</span>
            </div>
          </div>

          {/* Daily Tx Per Terminal */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between font-semibold">
              <span className="text-slate-700">Tx / Day / Terminal:</span>
              <span className="text-slate-900 font-bold text-sm">{dailyTxPerTerminal} tx</span>
            </div>
            <input
              type="range"
              min={100}
              max={600}
              step={10}
              value={dailyTxPerTerminal}
              onChange={(e) => setDailyTxPerTerminal(Number(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>100 Conserv.</span>
              <span>320 Baseline</span>
              <span>600 High Vol</span>
            </div>
          </div>

          {/* Cash Consideration Split Slider */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between font-semibold">
              <span className="text-slate-700">Cash vs. Stock/Earnout:</span>
              <span className="text-violet-700 font-bold text-sm">{cashPortionPercent}% Cash</span>
            </div>
            <input
              type="range"
              min={40}
              max={100}
              step={5}
              value={cashPortionPercent}
              onChange={(e) => setCashPortionPercent(Number(e.target.value))}
              className="w-full accent-violet-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>40% ($10M)</span>
              <span>70% (${((targetValuation * 0.7)).toFixed(1)}M)</span>
              <span>100% Cash</span>
            </div>
          </div>

          {/* Central Bank Reserve Yield */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between font-semibold">
              <span className="text-slate-700">Central Bank Yield:</span>
              <span className="text-amber-700 font-bold text-sm">{cashReserveYieldRate}% APY</span>
            </div>
            <input
              type="range"
              min={2.0}
              max={6.0}
              step={0.25}
              value={cashReserveYieldRate}
              onChange={(e) => setCashReserveYieldRate(Number(e.target.value))}
              className="w-full accent-amber-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>2.0%</span>
              <span>4.75% Current</span>
              <span>6.0%</span>
            </div>
          </div>

          {/* Real-time Multi-Rail Daily Volume */}
          <div className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between font-semibold">
              <span className="text-slate-700">Daily RTGS Settled Msgs:</span>
              <span className="text-emerald-700 font-bold text-sm">{(settlementTxVolumeDaily / 1000000).toFixed(1)}M / day</span>
            </div>
            <input
              type="range"
              min={500000}
              max={10000000}
              step={500000}
              value={settlementTxVolumeDaily}
              onChange={(e) => setSettlementTxVolumeDaily(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>0.5M</span>
              <span>2.5M Baseline</span>
              <span>10.0M Max</span>
            </div>
          </div>
        </div>
      </div>

      {/* Revenue Breakdown Table & Cost Structure */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
        {/* Left: Revenue Inflow Streams */}
        <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                Pro-Forma Revenue Streams Breakdown
              </h3>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-700">
              ${(totalAnnualRevenue / 1000000).toFixed(2)}M / yr
            </span>
          </div>

          <div className="space-y-3 text-xs">
            {/* Stream 1 */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900 block">1. Physical ATM Fleet Interchange</span>
                <span className="text-slate-500 text-[11px]">{terminalCount} units &times; {dailyTxPerTerminal} tx/day @ ${surchargeFee} surcharge</span>
              </div>
              <div className="text-right">
                <span className="font-bold text-slate-900 block">${(netAtmInterchangeRevenue / 1000000).toFixed(2)}M</span>
                <span className="text-[10px] text-slate-500">{((netAtmInterchangeRevenue / totalAnnualRevenue) * 100).toFixed(1)}% of total</span>
              </div>
            </div>

            {/* Stream 2 */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900 block">2. Real-Time Rail Clearinghouse Fees</span>
                <span className="text-slate-500 text-[11px]">FedNow, Lynx, SWIFT, SEPA Instant @ ${settlementFeePerTx}/tx</span>
              </div>
              <div className="text-right">
                <span className="font-bold text-slate-900 block">${(annualRailRevenue / 1000000).toFixed(2)}M</span>
                <span className="text-[10px] text-slate-500">{((annualRailRevenue / totalAnnualRevenue) * 100).toFixed(1)}% of total</span>
              </div>
            </div>

            {/* Stream 3 */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900 block">3. Central Bank Cash Float Yield</span>
                <span className="text-slate-500 text-[11px]">$22.32M USD reserves @ {cashReserveYieldRate}% BOC &amp; Fed overnight rate</span>
              </div>
              <div className="text-right">
                <span className="font-bold text-slate-900 block">${(annualTreasuryYield / 1000000).toFixed(2)}M</span>
                <span className="text-[10px] text-slate-500">{((annualTreasuryYield / totalAnnualRevenue) * 100).toFixed(1)}% of total</span>
              </div>
            </div>

            {/* Stream 4 */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900 block">4. Enterprise Micro-Kernel Core Licenses</span>
                <span className="text-slate-500 text-[11px]">Tier-1 neo-bank and credit union deterministic engine deployments</span>
              </div>
              <div className="text-right">
                <span className="font-bold text-slate-900 block">${(enterpriseLicenseRevenue / 1000000).toFixed(2)}M</span>
                <span className="text-[10px] text-slate-500">{((enterpriseLicenseRevenue / totalAnnualRevenue) * 100).toFixed(1)}% of total</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: OPEX & Deal Structure */}
        <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-blue-600" />
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                OPEX &amp; Deal Consideration Structure
              </h3>
            </div>
            <span className="text-xs font-mono font-bold text-slate-600">
              Gross Margin: {grossMargin.toFixed(1)}%
            </span>
          </div>

          {/* Deal Structure Card */}
          <div className="p-4 rounded-xl bg-slate-900 text-white space-y-2 text-xs">
            <div className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
              Acquisition Consideration Breakdown ($${targetValuation}M Total)
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-2.5 rounded-lg bg-slate-800 border border-slate-700">
                <span className="text-slate-400 block text-[10px]">Upfront Cash at Close</span>
                <strong className="text-base text-white block">${(cashAtCloseUSD / 1000000).toFixed(2)}M USD</strong>
                <span className="text-[10px] text-emerald-400 font-semibold">{cashPortionPercent}% of total</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-800 border border-slate-700">
                <span className="text-slate-400 block text-[10px]">Equity / Milestone Earnout</span>
                <strong className="text-base text-white block">${(earnoutOrEquityUSD / 1000000).toFixed(2)}M USD</strong>
                <span className="text-[10px] text-blue-400 font-semibold">{100 - cashPortionPercent}% of total</span>
              </div>
            </div>
          </div>

          {/* OPEX items */}
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Armored Cash-in-Transit (Brink&apos;s / Garda)</span>
              <span className="font-semibold text-slate-900">${(cashInTransitArmoredOpex / 1000).toFixed(0)}k / yr</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Kernel Infrastructure &amp; Nitro Enclaves</span>
              <span className="font-semibold text-slate-900">${(hostingAndInfraOpex / 1000).toFixed(0)}k / yr</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Vault Surety Insurance &amp; FINTRAC/AML</span>
              <span className="font-semibold text-slate-900">${(complianceAndInsuranceOpex / 1000).toFixed(0)}k / yr</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100 font-bold">
              <span className="text-slate-900">Total Operational Overhead</span>
              <span className="text-rose-600">${(totalOpex / 1000000).toFixed(2)}M / yr</span>
            </div>
            <div className="flex justify-between py-2 bg-emerald-50 px-3 rounded-lg font-bold text-emerald-900">
              <span>Pro-Forma Net Operating EBITDA</span>
              <span className="text-emerald-700">${(ebitda / 1000000).toFixed(2)}M / yr</span>
            </div>
          </div>
        </div>
      </div>

      {/* M&A Market Comparable Transactions */}
      <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-violet-600" />
            <h3 className="font-bold text-slate-900 text-sm sm:text-base">
              M&amp;A Precedent Transactions &amp; Multiple Benchmarks
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            Source: PitchBook &amp; FT Partners Deal Intelligence
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 font-semibold uppercase text-[10px]">
                <th className="pb-2">Target Asset</th>
                <th className="pb-2">Acquiring Institution</th>
                <th className="pb-2">Transaction Value</th>
                <th className="pb-2">EV / Revenue</th>
                <th className="pb-2">EV / EBITDA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {comps.map((c, i) => (
                <tr 
                  key={c.target} 
                  className={`transition-colors ${
                    i === comps.length - 1 ? 'bg-emerald-50/80 font-bold text-emerald-950' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-2.5">
                    {c.target}
                    {i === comps.length - 1 && (
                      <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] bg-emerald-600 text-white font-bold">
                        Subject
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 text-slate-600">{c.acquirer}</td>
                  <td className="py-2.5 text-slate-900 font-bold">{c.dealSize}</td>
                  <td className="py-2.5 text-blue-700 font-mono">{c.evRev}</td>
                  <td className="py-2.5 text-violet-700 font-mono">{c.evEbitda}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
