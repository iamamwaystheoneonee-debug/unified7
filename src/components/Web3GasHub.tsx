import React, { useState, useEffect } from 'react';
import { Fuel, Zap, Globe, ArrowRightLeft, ShieldCheck, Wallet, RefreshCw, CheckCircle2, Layers } from 'lucide-react';
import { NetworkGasInfo } from '../types';

interface Web3GasHubProps {
  showToast: (msg: string, type: 'success' | 'info' | 'error') => void;
}

export default function Web3GasHub({ showToast }: Web3GasHubProps) {
  // Live gas ticker state
  const [gasData, setGasData] = useState<NetworkGasInfo[]>([]);
  const [isRefreshingGas, setIsRefreshingGas] = useState(false);

  // Bridge calculator state
  const [bridgeFrom, setBridgeFrom] = useState('Ethereum Mainnet');
  const [bridgeTo, setBridgeTo] = useState('Base (Coinbase L2)');
  const [bridgeAsset, setBridgeAsset] = useState('USDC');
  const [bridgeAmount, setBridgeAmount] = useState('500');

  // Web3 Wallet state
  const [connectedWallet, setConnectedWallet] = useState<string | null>(null);

  const handleRefreshGas = async () => {
    setIsRefreshingGas(true);
    try {
      const response = await fetch('/api/gas', { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success !== true || !Array.isArray(data.networks)) {
        throw new Error(data.message || 'Live RPC gas estimates are unavailable.');
      }
      setGasData(data.networks);
      if (data.networks.length === 0) throw new Error('No network returned a valid live gas estimate.');
      showToast('Gas estimates refreshed from live chain RPC endpoints.', 'success');
    } catch (error: any) {
      setGasData([]);
      showToast(error?.message || 'Live gas estimates unavailable. No synthetic values were substituted.', 'error');
    } finally {
      setIsRefreshingGas(false);
    }
  };

  useEffect(() => { void handleRefreshGas(); }, []);

  const handleSimulateBridge = () => {
    showToast('Bridge execution is unavailable until a real bridge quote, signer, and provider submission adapter are connected. No assets were moved.', 'error');
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white rounded-2xl border border-gray-200/80 p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-50 text-cyan-700 text-xs font-semibold mb-3">
              <Fuel className="w-3.5 h-3.5" />
              On-Chain Mempool & Gas Tracker
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">
              Web3 Ecosystem & Multi-Chain Gas Hub
            </h1>
            <p className="text-gray-500 text-sm sm:text-base mt-1 max-w-2xl">
              Real-time gas price tracking across Ethereum L1, Base L2, Solana, and rollup ecosystems. Plan your decentralized transactions and bridge assets with minimal slippage.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleRefreshGas}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-gray-200 text-gray-700 text-xs font-semibold hover:bg-gray-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingGas ? 'animate-spin' : ''}`} />
              Refresh Mempool
            </button>
          </div>
        </div>

        {/* Highlight: Base L2 savings */}
        <div className="mt-6 p-4 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#0052FF] flex items-center justify-center text-white font-bold text-base shadow-xs">
              B
            </div>
            <div>
              <div className="font-bold text-gray-900 text-sm flex items-center gap-2">
                Base L2 Network by Coinbase
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                  Live fee comparison unavailable
                </span>
              </div>
              <div className="text-xs text-gray-600 mt-0.5">
                Fees and finality are shown only when measured from live provider responses.
              </div>
            </div>
          </div>

          <button
            onClick={() => { setBridgeFrom('Base (Coinbase L2)'); showToast('Base selected as the source network. No bridge transaction was executed.', 'info'); }}
            className="px-4 py-2 rounded-xl bg-[#0052FF] text-white text-xs font-semibold hover:bg-blue-600 cursor-pointer shrink-0"
          >
            Route via Base L2
          </button>
        </div>
      </div>

      {/* Multi-chain Gas Comparison Table */}
      <div className="bg-white rounded-2xl border border-gray-200/80 p-6 shadow-xs">
        <h2 className="text-lg font-bold text-gray-900 mb-4">Live Multi-Chain Gas Rates</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {gasData.length === 0 && <p className="text-sm text-gray-500">No live gas estimates are available. Static estimates are not shown.</p>}
          {gasData.map((net) => (
            <div
              key={net.network}
              className="p-5 rounded-xl border border-gray-200 hover:border-blue-300 transition-all bg-white shadow-xs"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="font-bold text-gray-900 text-sm">{net.network}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold uppercase">
                  {net.status}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">Standard Gas:</span>
                  <span className="font-semibold text-gray-900">{net.gweiStandard} Gwei</span>
                </div>
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">Priority (Fast):</span>
                  <span className="font-semibold text-gray-900">{net.gweiFast} Gwei</span>
                </div>
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">Est. Transfer Cost:</span>
                  <span className="font-bold text-emerald-600">${net.usdEstimatedTransferFee}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-gray-500">Average Block Time:</span>
                  <span className="text-gray-700">{net.blockTimeSeconds}s</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Cross-Chain Bridge Estimator */}
      <div className="bg-white rounded-2xl border border-gray-200/80 p-6 shadow-xs">
        <div className="flex items-center gap-2 mb-2">
          <ArrowRightLeft className="w-5 h-5 text-[#0052FF]" />
          <h2 className="text-lg font-bold text-gray-900">Cross-Chain Bridge & Hop Estimator</h2>
        </div>
        <p className="text-xs text-gray-500 mb-6">
          Calculate native bridge fees and liquidity times between Layer-1 and Layer-2 rollups.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Origin Network</label>
            <select
              value={bridgeFrom}
              onChange={(e) => setBridgeFrom(e.target.value)}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-[#0052FF]"
            >
              <option value="Ethereum Mainnet">Ethereum Mainnet (L1)</option>
              <option value="Base (Coinbase L2)">Base (Coinbase L2)</option>
              <option value="Arbitrum One">Arbitrum One</option>
              <option value="Polygon PoS">Polygon PoS</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Destination Network</label>
            <select
              value={bridgeTo}
              onChange={(e) => setBridgeTo(e.target.value)}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-[#0052FF]"
            >
              <option value="Base (Coinbase L2)">Base (Coinbase L2)</option>
              <option value="Ethereum Mainnet">Ethereum Mainnet (L1)</option>
              <option value="Arbitrum One">Arbitrum One</option>
              <option value="Polygon PoS">Polygon PoS</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Amount ({bridgeAsset})</label>
            <input
              type="number"
              value={bridgeAmount}
              onChange={(e) => setBridgeAmount(e.target.value)}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-[#0052FF]"
              placeholder="100"
            />
          </div>

          <div>
            <button
              onClick={handleSimulateBridge}
              className="w-full py-2.5 rounded-xl bg-[#0052FF] text-white text-xs font-semibold hover:bg-blue-600 transition-colors cursor-pointer shadow-xs"
            >
              Bridge execution unavailable
            </button>
          </div>
        </div>

        <div className="mt-5 p-4 rounded-xl bg-gray-50 border border-gray-200/70 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <span className="text-gray-500">Estimated Duration:</span>
            <div className="font-bold text-gray-900 text-sm mt-0.5">Not available — no verified bridge quote</div>
          </div>
          <div>
            <span className="text-gray-500">Protocol Bridge Fee:</span>
            <div className="font-bold text-emerald-600 text-sm mt-0.5">Not available — provider fee not verified</div>
          </div>
          <div>
            <span className="text-gray-500">Net Arrival:</span>
            <div className="font-bold text-gray-900 text-sm mt-0.5">
              Not calculated — no provider quote
            </div>
          </div>
        </div>
      </div>

      {/* Injected Web3 wallet connection */}
      <div className="bg-white rounded-2xl border border-gray-200/80 p-6 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-50 text-[#0052FF]">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-gray-900 text-sm">Self-Custodial Web3 Wallet Status</h3>
              <p className="text-xs text-gray-500">Connected: {connectedWallet || 'None'}</p>
            </div>
          </div>

          <button
            onClick={async () => {
              if (connectedWallet) {
                setConnectedWallet(null);
                showToast('Wallet disconnected from this page. Provider-side permissions may remain active.', 'info');
                return;
              }
              const ethereum = (window as any).ethereum;
              if (!ethereum?.request) {
                showToast('No compatible injected wallet provider was detected. No wallet was connected.', 'error');
                return;
              }
              try {
                const accounts = await ethereum.request({ method: 'eth_requestAccounts' });
                const account = Array.isArray(accounts) ? String(accounts[0] || '') : '';
                if (!/^0x[a-fA-F0-9]{40}$/.test(account)) throw new Error('Wallet provider returned no valid EVM account.');
                setConnectedWallet(account);
                showToast('Wallet account connected from the injected provider.', 'success');
              } catch (error: any) {
                showToast(error?.message || 'Wallet connection was rejected or failed.', 'error');
              }
            }}
            className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            {connectedWallet ? 'Disconnect' : 'Connect Smart Wallet'}
          </button>
        </div>
      </div>
    </div>
  );
}
