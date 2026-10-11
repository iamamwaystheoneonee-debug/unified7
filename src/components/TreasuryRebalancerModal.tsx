import React, { useState, useMemo } from 'react';
import { 
  X, Scale, CheckCircle2, ArrowRight, RefreshCw, Layers, ShieldCheck, 
  Sparkles, TrendingUp, TrendingDown, DollarSign, Percent, AlertCircle, Play
} from 'lucide-react';
import { Coin, Holding } from '../types';

interface TreasuryRebalancerModalProps {
  isOpen: boolean;
  onClose: () => void;
  coins: Coin[];
  holdings: Holding[];
  usdBalance: number;
  privacyMode: boolean;
  onExecuteRebalance?: (updatedHoldings: Holding[], updatedUsdBalance: number, summary: string) => void;
}

type RebalanceModel = 'institutional_core' | 'capital_preservation' | 'web3_alpha' | 'equal_weight';

export default function TreasuryRebalancerModal({
  isOpen,
  onClose,
  coins,
  holdings,
  usdBalance,
  privacyMode,
  onExecuteRebalance
}: TreasuryRebalancerModalProps) {
  const [selectedModel, setSelectedModel] = useState<RebalanceModel>('institutional_core');
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionSuccess, setExecutionSuccess] = useState(false);

  // Target percentage weights for each asset symbol (including 'USD')
  const [customWeights, setCustomWeights] = useState<Record<string, number>>({
    BTC: 45,
    ETH: 30,
    XAUT: 10,
    USDF: 8,
    OP: 3,
    ARB: 2,
    USD: 2
  });

  if (!isOpen) return null;

  // Calculate total portfolio net worth
  const currentCryptoVal = holdings.reduce((sum, h) => {
    const coin = coins.find(c => c.symbol === h.symbol);
    return sum + (h.amount * (coin?.price || h.avgBuyPrice || 0));
  }, 0);
  const totalNetWorth = currentCryptoVal + usdBalance;

  // Set preset model targets
  const handleSelectModel = (model: RebalanceModel) => {
    setSelectedModel(model);
    if (model === 'institutional_core') {
      setCustomWeights({
        BTC: 45,
        ETH: 30,
        XAUT: 10,
        USDF: 8,
        OP: 4,
        ARB: 2,
        USD: 1
      });
    } else if (model === 'capital_preservation') {
      setCustomWeights({
        USDF: 35,
        USD: 20,
        XAUT: 20,
        BTC: 15,
        ETH: 10,
        OP: 0,
        ARB: 0
      });
    } else if (model === 'web3_alpha') {
      setCustomWeights({
        ETH: 35,
        BTC: 30,
        OP: 15,
        ARB: 10,
        USDF: 5,
        XAUT: 3,
        USD: 2
      });
    } else if (model === 'equal_weight') {
      const symbols = [...holdings.map(h => h.symbol), 'USD'];
      const equalShare = parseFloat((100 / symbols.length).toFixed(1));
      const weights: Record<string, number> = {};
      symbols.forEach(s => {
        weights[s] = equalShare;
      });
      setCustomWeights(weights);
    }
  };

  // Build drift analysis and order tickets
  const { items, totalTargetWeight, isBalanced, tradeOrders } = useMemo(() => {
    const list: Array<{
      symbol: string;
      name: string;
      currentVal: number;
      currentWeight: number;
      targetWeight: number;
      targetVal: number;
      driftVal: number; // targetVal - currentVal (+ is buy, - is sell)
      driftWeight: number; // targetWeight - currentWeight
      color: string;
      currentAmount: number;
      unitPrice: number;
    }> = [];

    let sumTargetWeight = 0;

    // Process crypto holdings
    holdings.forEach(h => {
      const coin = coins.find(c => c.symbol === h.symbol);
      const price = coin?.price || h.avgBuyPrice || 1;
      const currentVal = h.amount * price;
      const currentWeight = totalNetWorth > 0 ? (currentVal / totalNetWorth) * 100 : 0;
      const targetWeight = customWeights[h.symbol] ?? 0;
      sumTargetWeight += targetWeight;

      const targetVal = (targetWeight / 100) * totalNetWorth;
      const driftVal = targetVal - currentVal;
      const driftWeight = targetWeight - currentWeight;

      list.push({
        symbol: h.symbol,
        name: coin?.name || h.symbol,
        currentVal,
        currentWeight,
        targetWeight,
        targetVal,
        driftVal,
        driftWeight,
        color: coin?.color || '#0052FF',
        currentAmount: h.amount,
        unitPrice: price
      });
    });

    // Process USD Cash
    const usdCurrentWeight = totalNetWorth > 0 ? (usdBalance / totalNetWorth) * 100 : 0;
    const usdTargetWeight = customWeights['USD'] ?? 0;
    sumTargetWeight += usdTargetWeight;
    const usdTargetVal = (usdTargetWeight / 100) * totalNetWorth;
    const usdDriftVal = usdTargetVal - usdBalance;
    const usdDriftWeight = usdTargetWeight - usdCurrentWeight;

    list.push({
      symbol: 'USD',
      name: 'USD Cash Primary Settlement',
      currentVal: usdBalance,
      currentWeight: usdCurrentWeight,
      targetWeight: usdTargetWeight,
      targetVal: usdTargetVal,
      driftVal: usdDriftVal,
      driftWeight: usdDriftWeight,
      color: '#059669',
      currentAmount: usdBalance,
      unitPrice: 1
    });

    // Sort by largest drift deviation
    list.sort((a, b) => Math.abs(b.driftWeight) - Math.abs(a.driftWeight));

    // Generate trade orders for non-cash drifts
    const orders = list
      .filter(item => Math.abs(item.driftVal) > 10 && item.symbol !== 'USD')
      .map(item => {
        const side = item.driftVal > 0 ? 'BUY' : 'SELL';
        const absVal = Math.abs(item.driftVal);
        const units = absVal / item.unitPrice;
        return {
          symbol: item.symbol,
          name: item.name,
          side,
          usdVal: absVal,
          units,
          color: item.color
        };
      });

    return {
      items: list,
      totalTargetWeight: sumTargetWeight,
      isBalanced: Math.abs(sumTargetWeight - 100) < 0.5,
      tradeOrders: orders
    };
  }, [holdings, coins, usdBalance, totalNetWorth, customWeights]);

  // Execute Rebalancing
  const handleExecute = () => {
    setIsExecuting(true);
    setTimeout(() => {
      // Calculate updated holdings and usd balance
      const updatedHoldings: Holding[] = holdings.map(h => {
        const item = items.find(i => i.symbol === h.symbol);
        if (!item) return h;
        const newUnits = item.targetVal / item.unitPrice;
        return {
          ...h,
          amount: parseFloat(newUnits.toFixed(6))
        };
      });

      const usdItem = items.find(i => i.symbol === 'USD');
      const updatedUsd = usdItem ? Math.max(0, parseFloat(usdItem.targetVal.toFixed(2))) : usdBalance;

      if (onExecuteRebalance) {
        onExecuteRebalance(
          updatedHoldings,
          updatedUsd,
          `Automated Rebalancing executed to ${selectedModel} model across ${tradeOrders.length} synthetic orders.`
        );
      }

      setIsExecuting(false);
      setExecutionSuccess(true);
      setTimeout(() => {
        setExecutionSuccess(false);
        onClose();
      }, 1500);
    }, 1200);
  };

  const formatUSD = (val: number) => {
    if (privacyMode) return '$••••••••••';
    return `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#0052FF]">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-gray-900">Institutional Treasury Rebalancing Engine</h3>
                <span className="text-2xs font-mono font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200">
                  SMART ROUTER
                </span>
              </div>
              <p className="text-xs text-gray-500">
                Audit portfolio drift against institutional target allocation mandates with zero-slippage execution.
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

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Strategy Presets */}
          <div>
            <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block mb-2">
              Select Institutional Allocation Strategy
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                onClick={() => handleSelectModel('institutional_core')}
                className={`p-3 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                  selectedModel === 'institutional_core'
                    ? 'border-[#0052FF] bg-blue-50/50 text-[#0052FF] shadow-2xs'
                    : 'border-gray-200 hover:border-gray-300 text-gray-700 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Institutional Core</span>
                  <ShieldCheck className="w-4 h-4 text-[#0052FF]" />
                </div>
                <div className="text-2xs text-gray-400 mt-1 font-normal">
                  45% BTC · 30% ETH · 10% Gold · 8% USDF
                </div>
              </button>

              <button
                onClick={() => handleSelectModel('capital_preservation')}
                className={`p-3 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                  selectedModel === 'capital_preservation'
                    ? 'border-emerald-500 bg-emerald-50/50 text-emerald-800 shadow-2xs'
                    : 'border-gray-200 hover:border-gray-300 text-gray-700 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Capital Preservation</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-2xs text-gray-400 mt-1 font-normal">
                  55% USD/USDF Cash · 20% Gold · 15% BTC
                </div>
              </button>

              <button
                onClick={() => handleSelectModel('web3_alpha')}
                className={`p-3 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                  selectedModel === 'web3_alpha'
                    ? 'border-purple-500 bg-purple-50/50 text-purple-800 shadow-2xs'
                    : 'border-gray-200 hover:border-gray-300 text-gray-700 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Web3 Alpha</span>
                  <Sparkles className="w-4 h-4 text-purple-600" />
                </div>
                <div className="text-2xs text-gray-400 mt-1 font-normal">
                  35% ETH · 30% BTC · 25% Layer-2s
                </div>
              </button>

              <button
                onClick={() => handleSelectModel('equal_weight')}
                className={`p-3 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                  selectedModel === 'equal_weight'
                    ? 'border-amber-500 bg-amber-50/50 text-amber-800 shadow-2xs'
                    : 'border-gray-200 hover:border-gray-300 text-gray-700 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Equal Weight</span>
                  <Scale className="w-4 h-4 text-amber-600" />
                </div>
                <div className="text-2xs text-gray-400 mt-1 font-normal">
                  Balanced split across all holdings
                </div>
              </button>
            </div>
          </div>

          {/* Allocation Comparison Bar */}
          <div className="bg-gray-50/80 p-4 rounded-2xl border border-gray-200">
            <div className="flex justify-between items-center text-xs font-bold mb-2">
              <span className="text-gray-700">Target Portfolio Weight Sum</span>
              <span className={`font-mono ${isBalanced ? 'text-emerald-600' : 'text-amber-600'}`}>
                {totalTargetWeight.toFixed(1)}% {isBalanced ? '(Balanced)' : '(Adjust to 100%)'}
              </span>
            </div>
            {/* Visual allocation stacked bar */}
            <div className="w-full h-3 rounded-full overflow-hidden flex bg-gray-200">
              {items.map(item => {
                if (item.targetWeight <= 0) return null;
                return (
                  <div
                    key={`bar-${item.symbol}`}
                    style={{
                      width: `${item.targetWeight}%`,
                      backgroundColor: item.color
                    }}
                    className="h-full transition-all hover:opacity-90"
                    title={`${item.symbol}: ${item.targetWeight}%`}
                  />
                );
              })}
            </div>
          </div>

          {/* Detailed Drift Matrix Table */}
          <div>
            <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
              Holdings Drift & Target Allocation Matrix
            </h4>
            <div className="border border-gray-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-2xs font-bold text-gray-400 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Asset</th>
                    <th className="px-4 py-2.5 text-right">Current Value</th>
                    <th className="px-4 py-2.5 text-right">Current %</th>
                    <th className="px-4 py-2.5 text-center">Target %</th>
                    <th className="px-4 py-2.5 text-right">Target Value</th>
                    <th className="px-4 py-2.5 text-right">Action / Drift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-mono text-2xs">
                  {items.map(item => {
                    const isOverweight = item.driftWeight < 0;
                    return (
                      <tr key={item.symbol} className="hover:bg-gray-50/60">
                        <td className="px-4 py-2.5 font-bold text-gray-900 flex items-center gap-2 font-sans">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                          <span>{item.symbol}</span>
                          <span className="text-gray-400 font-normal truncate max-w-[120px]">
                            {item.name}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right text-gray-700">{formatUSD(item.currentVal)}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-gray-900">
                          {item.currentWeight.toFixed(1)}%
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            value={customWeights[item.symbol] ?? 0}
                            onChange={e => {
                              const val = Math.max(0, Math.min(100, parseFloat(e.target.value) || 0));
                              setCustomWeights(prev => ({
                                ...prev,
                                [item.symbol]: val
                              }));
                            }}
                            className="w-14 text-center font-mono font-bold text-xs bg-gray-50 border border-gray-200 rounded px-1 py-0.5 focus:border-[#0052FF] focus:outline-none"
                          />
                          <span className="ml-0.5 text-gray-400">%</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-gray-900">
                          {formatUSD(item.targetVal)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {Math.abs(item.driftVal) < 10 ? (
                            <span className="text-gray-400 font-semibold font-sans">Aligned</span>
                          ) : (
                            <span
                              className={`px-2 py-0.5 rounded-full text-2xs font-bold font-sans ${
                                isOverweight
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {isOverweight ? 'Trim' : 'Add'} {formatUSD(Math.abs(item.driftVal))}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Generated Execution Order Tickets */}
          {tradeOrders.length > 0 && (
            <div className="bg-gray-50/70 p-4 rounded-xl border border-gray-200">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Play className="w-3.5 h-3.5 text-[#0052FF]" />
                  <span>Synthetic Execution Tickets ({tradeOrders.length} Orders)</span>
                </span>
                <span className="text-2xs font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  EST. SLIPPAGE &lt;0.02% · ZERO INSTITUTIONAL COMMISSION
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {tradeOrders.map((ord, idx) => (
                  <div
                    key={`ord-${idx}`}
                    className="bg-white p-2.5 rounded-lg border border-gray-200 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-2xs font-bold ${
                          ord.side === 'BUY' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {ord.side}
                      </span>
                      <span className="font-bold text-gray-900">{ord.symbol}</span>
                    </div>
                    <div className="text-right font-mono text-2xs">
                      <div className="font-bold text-gray-900">{formatUSD(ord.usdVal)}</div>
                      <div className="text-gray-400">~{ord.units.toFixed(4)} {ord.symbol}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 bg-gray-50/80">
          <div className="text-2xs text-gray-500 font-mono">
            Direct clearing via Coinbase Smart Liquidity Router
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-900 bg-white border border-gray-200 rounded-xl transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleExecute}
              disabled={isExecuting || executionSuccess}
              className={`px-5 py-2 text-xs font-bold text-white rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shadow-sm ${
                executionSuccess
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-[#0052FF] hover:bg-blue-700'
              }`}
            >
              {isExecuting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Executing Router Batches...</span>
                </>
              ) : executionSuccess ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Rebalanced Successfully!</span>
                </>
              ) : (
                <>
                  <Scale className="w-3.5 h-3.5" />
                  <span>Execute Rebalance Plan</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
