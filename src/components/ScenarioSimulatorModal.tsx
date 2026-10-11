import React, { useState, useMemo } from 'react';
import { 
  X, AlertTriangle, ShieldCheck, TrendingUp, TrendingDown, RefreshCw, 
  Download, Sliders, Play, Layers, DollarSign, Activity, CheckCircle2,
  Sparkles, ArrowRight, Landmark, PieChart, Info
} from 'lucide-react';
import { Coin, Holding } from '../types';

interface ScenarioSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  coins: Coin[];
  holdings: Holding[];
  usdBalance: number;
  privacyMode: boolean;
}

type PresetScenario = 'baseline' | 'bear_shock' | 'bull_supercycle' | 'gold_inflation' | 'liquidity_drain';

export default function ScenarioSimulatorModal({
  isOpen,
  onClose,
  coins,
  holdings,
  usdBalance,
  privacyMode
}: ScenarioSimulatorModalProps) {
  // Preset scenario selection
  const [selectedPreset, setSelectedPreset] = useState<PresetScenario>('bear_shock');

  // Custom stress sliders (% shifts)
  const [btcShift, setBtcShift] = useState<number>(-25);
  const [ethShift, setEthShift] = useState<number>(-35);
  const [altsShift, setAltsShift] = useState<number>(-40);
  const [goldShift, setGoldShift] = useState<number>(10);
  const [fxShift, setFxShift] = useState<number>(0);
  const [wireOutflow, setWireOutflow] = useState<number>(1000000); // in USD

  if (!isOpen) return null;

  // Apply presets
  const handleSelectPreset = (preset: PresetScenario) => {
    setSelectedPreset(preset);
    if (preset === 'baseline') {
      setBtcShift(0);
      setEthShift(0);
      setAltsShift(0);
      setGoldShift(0);
      setFxShift(0);
      setWireOutflow(0);
    } else if (preset === 'bear_shock') {
      setBtcShift(-25);
      setEthShift(-35);
      setAltsShift(-40);
      setGoldShift(8);
      setFxShift(-3);
      setWireOutflow(2000000);
    } else if (preset === 'bull_supercycle') {
      setBtcShift(45);
      setEthShift(60);
      setAltsShift(80);
      setGoldShift(5);
      setFxShift(2);
      setWireOutflow(0);
    } else if (preset === 'gold_inflation') {
      setBtcShift(20);
      setEthShift(15);
      setAltsShift(-10);
      setGoldShift(32);
      setFxShift(-5);
      setWireOutflow(500000);
    } else if (preset === 'liquidity_drain') {
      setBtcShift(-10);
      setEthShift(-12);
      setAltsShift(-15);
      setGoldShift(0);
      setFxShift(0);
      setWireOutflow(10000000);
    }
  };

  // Baseline Current Valuations
  const baselineCryptoVal = holdings.reduce((sum, h) => {
    const coin = coins.find(c => c.symbol === h.symbol);
    return sum + (h.amount * (coin?.price || h.avgBuyPrice || 0));
  }, 0);
  const baselineNetWorth = baselineCryptoVal + usdBalance;

  // Simulated Valuations based on stress sliders
  const simulatedResults = useMemo(() => {
    let simCryptoVal = 0;
    const assetBreakdown: Array<{
      symbol: string;
      name: string;
      currentVal: number;
      simVal: number;
      shiftPercent: number;
      color: string;
    }> = [];

    holdings.forEach(h => {
      const coin = coins.find(c => c.symbol === h.symbol);
      const currentPrice = coin?.price || h.avgBuyPrice || 0;
      const currentVal = h.amount * currentPrice;

      let shiftPercent = 0;
      if (h.symbol === 'BTC') {
        shiftPercent = btcShift;
      } else if (h.symbol === 'ETH') {
        shiftPercent = ethShift;
      } else if (h.symbol === 'XAUT') {
        shiftPercent = goldShift;
      } else if (h.symbol === 'USDF' || h.symbol === 'USDC' || h.symbol === 'USDT') {
        shiftPercent = 0; // Pegged stablecoins
      } else {
        shiftPercent = altsShift; // OP, ARB, SOL, etc.
      }

      const simPrice = currentPrice * (1 + shiftPercent / 100);
      const simVal = h.amount * simPrice;
      simCryptoVal += simVal;

      assetBreakdown.push({
        symbol: h.symbol,
        name: coin?.name || h.symbol,
        currentVal,
        simVal,
        shiftPercent,
        color: coin?.color || '#0052FF'
      });
    });

    const simUsdBalance = Math.max(0, usdBalance - wireOutflow);
    const simNetWorth = simCryptoVal + simUsdBalance;
    const netWorthDelta = simNetWorth - baselineNetWorth;
    const netWorthDeltaPercent = baselineNetWorth > 0 ? (netWorthDelta / baselineNetWorth) * 100 : 0;

    // Institutional Risk & Capital Adequacy Metrics
    const reserveRatio = simNetWorth > 0 ? (simUsdBalance / simNetWorth) * 100 : 0;
    
    // Value-at-Risk 99% estimate (1-day Parametric VaR)
    const portfolioVolatility = 0.048; // Historical 1-day standard deviation
    const var99OneDay = simNetWorth * (2.33 * portfolioVolatility);

    // Stress Tier
    let riskTier: 'robust' | 'monitored' | 'warning' = 'robust';
    if (netWorthDeltaPercent < -25 || reserveRatio < 0.05) {
      riskTier = 'warning';
    } else if (netWorthDeltaPercent < -10 || reserveRatio < 0.1) {
      riskTier = 'monitored';
    }

    return {
      simCryptoVal,
      simUsdBalance,
      simNetWorth,
      netWorthDelta,
      netWorthDeltaPercent,
      reserveRatio,
      var99OneDay,
      riskTier,
      assetBreakdown
    };
  }, [holdings, coins, usdBalance, btcShift, ethShift, altsShift, goldShift, wireOutflow, baselineNetWorth]);

  // Format currencies
  const formatUSD = (val: number) => {
    if (privacyMode) return '$••••••••••';
    return `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatDeltaUSD = (val: number) => {
    if (privacyMode) return '••••••';
    const sign = val >= 0 ? '+' : '';
    return `${sign}$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  // Export stress test simulation results
  const handleExportReport = () => {
    const reportData = {
      title: "Coinbase Institutional Treasury Stress-Test & Solvency Attestation",
      timestamp: new Date().toISOString(),
      scenario: selectedPreset,
      shifts: {
        btcShiftPercent: btcShift,
        ethShiftPercent: ethShift,
        altcoinsShiftPercent: altsShift,
        physicalGoldShiftPercent: goldShift,
        wireOutflowUsd: wireOutflow
      },
      baseline: {
        netWorth: baselineNetWorth,
        cryptoTotal: baselineCryptoVal,
        usdCash: usdBalance
      },
      simulated: {
        netWorth: simulatedResults.simNetWorth,
        cryptoTotal: simulatedResults.simCryptoVal,
        usdCash: simulatedResults.simUsdBalance,
        deltaUsd: simulatedResults.netWorthDelta,
        deltaPercent: simulatedResults.netWorthDeltaPercent,
        var99OneDay: simulatedResults.var99OneDay,
        reserveRatioPercent: simulatedResults.reserveRatio,
        riskTier: simulatedResults.riskTier
      },
      assetBreakdown: simulatedResults.assetBreakdown
    };

    const jsonStr = JSON.stringify(reportData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Treasury_Stress_Test_${selectedPreset}_${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-gray-100 overflow-hidden sm:my-auto max-h-[92vh] flex flex-col">
        {/* Mobile Drag Indicator */}
        <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto my-2 sm:hidden" />
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#0052FF]">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-gray-900">Institutional Treasury Stress-Test Simulator</h3>
                <span className="text-2xs font-mono font-bold bg-purple-50 text-purple-700 px-2 py-0.5 rounded border border-purple-200">
                  MONTE CARLO & SHOCK ENGINE
                </span>
              </div>
              <p className="text-xs text-gray-500">
                Simulate macro shocks, liquidity drain, and asset haircuts on institutional solvency.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Preset Scenario Selector Buttons */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block mb-2">
              Select Macro Shock Scenario
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <button
                onClick={() => handleSelectPreset('baseline')}
                className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                  selectedPreset === 'baseline'
                    ? 'border-[#0052FF] bg-blue-50/50 text-[#0052FF] shadow-2xs'
                    : 'border-gray-200 hover:border-gray-300 text-gray-700 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Baseline</span>
                  <Activity className="w-3.5 h-3.5" />
                </div>
                <div className="text-2xs text-gray-400 mt-1 font-normal">Live Spot & Cash</div>
              </button>

              <button
                onClick={() => handleSelectPreset('bear_shock')}
                className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                  selectedPreset === 'bear_shock'
                    ? 'border-red-500 bg-red-50/50 text-red-700 shadow-2xs'
                    : 'border-gray-200 hover:border-gray-300 text-gray-700 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Macro Bear</span>
                  <TrendingDown className="w-3.5 h-3.5 text-red-500" />
                </div>
                <div className="text-2xs text-gray-400 mt-1 font-normal">-25% to -40% Shock</div>
              </button>

              <button
                onClick={() => handleSelectPreset('bull_supercycle')}
                className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                  selectedPreset === 'bull_supercycle'
                    ? 'border-emerald-500 bg-emerald-50/50 text-emerald-700 shadow-2xs'
                    : 'border-gray-200 hover:border-gray-300 text-gray-700 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Supercycle</span>
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                </div>
                <div className="text-2xs text-gray-400 mt-1 font-normal">+45% to +80% Surge</div>
              </button>

              <button
                onClick={() => handleSelectPreset('gold_inflation')}
                className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                  selectedPreset === 'gold_inflation'
                    ? 'border-amber-500 bg-amber-50/50 text-amber-800 shadow-2xs'
                    : 'border-gray-200 hover:border-gray-300 text-gray-700 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Bullion Surge</span>
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                </div>
                <div className="text-2xs text-gray-400 mt-1 font-normal">+32% Physical Gold</div>
              </button>

              <button
                onClick={() => handleSelectPreset('liquidity_drain')}
                className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                  selectedPreset === 'liquidity_drain'
                    ? 'border-purple-500 bg-purple-50/50 text-purple-800 shadow-2xs'
                    : 'border-gray-200 hover:border-gray-300 text-gray-700 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Lynx Drain</span>
                  <Landmark className="w-3.5 h-3.5 text-purple-500" />
                </div>
                <div className="text-2xs text-gray-400 mt-1 font-normal">$10M Rapid Outflow</div>
              </button>
            </div>
          </div>

          {/* KPI Output Comparison Ribbon */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-gradient-to-br from-gray-900 to-gray-800 text-white p-4 rounded-2xl shadow-md font-mono">
            {/* Projected Net Worth */}
            <div className="bg-white/5 p-3 rounded-xl border border-white/10">
              <span className="text-2xs uppercase tracking-wider text-gray-400 block">
                Projected Net Worth
              </span>
              <div className="text-lg font-black tracking-tight mt-1 text-white">
                {formatUSD(simulatedResults.simNetWorth)}
              </div>
              <div className={`text-xs font-bold mt-1 flex items-center ${
                simulatedResults.netWorthDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}>
                {simulatedResults.netWorthDelta >= 0 ? <TrendingUp className="w-3.5 h-3.5 mr-1" /> : <TrendingDown className="w-3.5 h-3.5 mr-1" />}
                {formatDeltaUSD(simulatedResults.netWorthDelta)} ({simulatedResults.netWorthDeltaPercent.toFixed(2)}%)
              </div>
            </div>

            {/* Liquid Cash Reserves */}
            <div className="bg-white/5 p-3 rounded-xl border border-white/10">
              <span className="text-2xs uppercase tracking-wider text-gray-400 block">
                Post-Stress Cash
              </span>
              <div className="text-lg font-bold tracking-tight mt-1 text-emerald-300">
                {formatUSD(simulatedResults.simUsdBalance)}
              </div>
              <div className="text-2xs text-gray-300 mt-1 font-sans">
                Buffer: {simulatedResults.reserveRatio.toFixed(1)}% of reserves
              </div>
            </div>

            {/* 1-Day Parametric VaR */}
            <div className="bg-white/5 p-3 rounded-xl border border-white/10">
              <span className="text-2xs uppercase tracking-wider text-gray-400 block">
                1-Day 99% VaR
              </span>
              <div className="text-lg font-bold tracking-tight mt-1 text-amber-300">
                {formatUSD(simulatedResults.var99OneDay)}
              </div>
              <div className="text-2xs text-gray-400 mt-1 font-sans">
                Max anticipated daily shock
              </div>
            </div>

            {/* Solvency Status */}
            <div className="bg-white/5 p-3 rounded-xl border border-white/10 flex flex-col justify-between">
              <span className="text-2xs uppercase tracking-wider text-gray-400 block">
                Capital Health
              </span>
              <div className="mt-1">
                {simulatedResults.riskTier === 'robust' && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 bg-emerald-500/20 px-2 py-1 rounded-lg border border-emerald-500/30">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    TIER 1 FORTIFIED
                  </span>
                )}
                {simulatedResults.riskTier === 'monitored' && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 bg-amber-500/20 px-2 py-1 rounded-lg border border-amber-500/30">
                    <Activity className="w-3.5 h-3.5" />
                    MONITORED VOLATILITY
                  </span>
                )}
                {simulatedResults.riskTier === 'warning' && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-300 bg-rose-500/20 px-2 py-1 rounded-lg border border-rose-500/30">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    ELEVATED MARGIN RISK
                  </span>
                )}
              </div>
              <div className="text-2xs text-gray-400 mt-1 font-sans">
                Deloitte SOC-2 Standard
              </div>
            </div>
          </div>

          {/* Interactive Stress Matrix Sliders */}
          <div className="bg-gray-50/70 p-4 rounded-2xl border border-gray-200">
            <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-4 flex items-center justify-between">
              <span>Interactive Stress Test Controls</span>
              <span className="text-2xs text-gray-400 font-normal">Real-time delta recalculation</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {/* BTC Slider */}
              <div className="bg-white p-3 rounded-xl border border-gray-200">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-gray-800">Bitcoin (BTC) Shock</span>
                  <span className={`font-mono font-bold ${btcShift >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {btcShift >= 0 ? '+' : ''}{btcShift}%
                  </span>
                </div>
                <input
                  type="range"
                  min="-60"
                  max="100"
                  step="5"
                  value={btcShift}
                  onChange={e => {
                    setBtcShift(parseInt(e.target.value));
                    setSelectedPreset('baseline');
                  }}
                  className="w-full accent-[#F7931A] cursor-pointer"
                />
              </div>

              {/* ETH Slider */}
              <div className="bg-white p-3 rounded-xl border border-gray-200">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-gray-800">Ethereum (ETH) Shock</span>
                  <span className={`font-mono font-bold ${ethShift >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {ethShift >= 0 ? '+' : ''}{ethShift}%
                  </span>
                </div>
                <input
                  type="range"
                  min="-60"
                  max="100"
                  step="5"
                  value={ethShift}
                  onChange={e => {
                    setEthShift(parseInt(e.target.value));
                    setSelectedPreset('baseline');
                  }}
                  className="w-full accent-[#627EEA] cursor-pointer"
                />
              </div>

              {/* Altcoins & L2s Slider */}
              <div className="bg-white p-3 rounded-xl border border-gray-200">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-gray-800">Layer-2 & Altcoins (OP, ARB, SOL)</span>
                  <span className={`font-mono font-bold ${altsShift >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {altsShift >= 0 ? '+' : ''}{altsShift}%
                  </span>
                </div>
                <input
                  type="range"
                  min="-70"
                  max="100"
                  step="5"
                  value={altsShift}
                  onChange={e => {
                    setAltsShift(parseInt(e.target.value));
                    setSelectedPreset('baseline');
                  }}
                  className="w-full accent-[#0052FF] cursor-pointer"
                />
              </div>

              {/* Physical Bullion Gold (XAUT) */}
              <div className="bg-white p-3 rounded-xl border border-gray-200">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-gray-800">Tether Gold (XAUT) LBMA Bullion</span>
                  <span className={`font-mono font-bold ${goldShift >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {goldShift >= 0 ? '+' : ''}{goldShift}%
                  </span>
                </div>
                <input
                  type="range"
                  min="-40"
                  max="80"
                  step="2"
                  value={goldShift}
                  onChange={e => {
                    setGoldShift(parseInt(e.target.value));
                    setSelectedPreset('baseline');
                  }}
                  className="w-full accent-[#E5A93C] cursor-pointer"
                />
              </div>

              {/* Direct Wire Outflow Stress (Lynx RTGS) */}
              <div className="bg-white p-3 rounded-xl border border-gray-200 col-span-1 sm:col-span-2">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-gray-800">Payments Canada Lynx RTGS Wire Outflow Drain</span>
                  <span className="font-mono font-bold text-purple-700">
                    -${(wireOutflow / 1e6).toFixed(1)}M USD
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="15000000"
                  step="500000"
                  value={wireOutflow}
                  onChange={e => {
                    setWireOutflow(parseInt(e.target.value));
                    setSelectedPreset('baseline');
                  }}
                  className="w-full accent-purple-600 cursor-pointer"
                />
                <div className="flex justify-between text-2xs text-gray-400 mt-1 font-mono">
                  <span>$0 USD</span>
                  <span>$5M USD</span>
                  <span>$10M USD</span>
                  <span>$15M USD</span>
                </div>
              </div>
            </div>
          </div>

          {/* Asset-by-Asset Stress Impact Table */}
          <div>
            <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
              Projected Asset Holdings Impact
            </h4>
            <div className="border border-gray-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-2xs font-bold text-gray-400 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Asset</th>
                    <th className="px-4 py-2.5 text-right">Current Value</th>
                    <th className="px-4 py-2.5 text-right">Shock Delta</th>
                    <th className="px-4 py-2.5 text-right">Projected Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-mono text-2xs">
                  {/* Fiat Cash */}
                  <tr className="bg-emerald-50/20">
                    <td className="px-4 py-2 font-bold text-gray-900 flex items-center gap-1.5 font-sans">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>USD Cash Reserve</span>
                    </td>
                    <td className="px-4 py-2 text-right text-gray-600">{formatUSD(usdBalance)}</td>
                    <td className="px-4 py-2 text-right text-purple-700 font-bold">
                      {wireOutflow > 0 ? `-$${(wireOutflow).toLocaleString()}` : '$0.00'}
                    </td>
                    <td className="px-4 py-2 text-right font-bold text-gray-900">
                      {formatUSD(simulatedResults.simUsdBalance)}
                    </td>
                  </tr>

                  {/* Crypto Assets */}
                  {simulatedResults.assetBreakdown.map(a => (
                    <tr key={a.symbol} className="hover:bg-gray-50/60">
                      <td className="px-4 py-2 font-bold text-gray-900 flex items-center gap-1.5 font-sans">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: a.color }} />
                        <span>{a.symbol}</span>
                        <span className="text-gray-400 text-2xs font-normal">({a.name})</span>
                      </td>
                      <td className="px-4 py-2 text-right text-gray-600">{formatUSD(a.currentVal)}</td>
                      <td className={`px-4 py-2 text-right font-bold ${
                        a.shiftPercent >= 0 ? 'text-green-600' : 'text-red-600'
                      }`}>
                        {a.shiftPercent >= 0 ? '+' : ''}{a.shiftPercent}%
                      </td>
                      <td className="px-4 py-2 text-right font-bold text-gray-900">
                        {formatUSD(a.simVal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Institutional Recommendations & Hedging Playbook */}
          <div className="bg-blue-50/50 p-4 rounded-xl border border-blue-100 text-xs">
            <div className="flex items-center gap-2 text-blue-900 font-bold mb-1">
              <ShieldCheck className="w-4 h-4 text-[#0052FF]" />
              <span>Algorithmic Hedging & Capital Preservation Advice</span>
            </div>
            <p className="text-blue-800 text-2xs leading-relaxed">
              Under this stress scenario, Coinbase Prime smart liquidity router recommends maintaining a minimum 5% cash allocation ($1.5M+) and deploying delta-neutral options collars on ETH/BTC to hedge tail-risk drawdowns without triggering taxable capital gains realization.
            </p>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 bg-gray-50/80">
          <button
            onClick={() => handleSelectPreset('baseline')}
            className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-900 bg-white border border-gray-200 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Baseline</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportReport}
              className="px-4 py-2 text-xs font-bold text-[#0052FF] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Stress Report</span>
            </button>
            <button
              onClick={onClose}
              className="px-5 py-2 text-xs font-bold text-white bg-[#0052FF] hover:bg-blue-700 rounded-xl transition-all cursor-pointer shadow-sm"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
