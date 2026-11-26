import React, { useState, useEffect } from 'react';
import { ArrowLeft, Search, Download, Activity, AlertCircle, ExternalLink } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { ethers } from 'ethers';
import { getSortedEndpointsForChain } from '../lib/rpc-fallback.js';

async function readEthereumBalance(address: string): Promise<{ balance: string; blockNumber: number }> {
  const endpoints = getSortedEndpointsForChain('Ethereum');
  for (const endpoint of endpoints) {
    try {
      const rpcCall = async (method: string, params: unknown[]) => {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          signal: AbortSignal.timeout(6000)
        });
        if (!response.ok) throw new Error('RPC_HTTP_' + response.status);
        const payload = await response.json() as any;
        if (payload?.error || payload?.result === undefined) throw new Error('RPC_METHOD_FAILED');
        return payload.result;
      };
      const chainId = BigInt(await rpcCall('eth_chainId', []));
      if (chainId !== 1n) continue;
      const blockTag = String(await rpcCall('eth_blockNumber', []));
      const rawBalance = String(await rpcCall('eth_getBalance', [address, blockTag]));
      if (!/^0x[0-9a-f]+$/i.test(rawBalance) || !/^0x[0-9a-f]+$/i.test(blockTag)) throw new Error('RPC_RESPONSE_INVALID');
      return { balance: ethers.formatEther(BigInt(rawBalance)), blockNumber: Number(BigInt(blockTag)) };
    } catch {
      // Try the next configured/public endpoint; never convert failure to zero.
    }
  }
  throw new Error('No Ethereum RPC endpoint returned a valid mainnet balance observation.');
}

interface PublicSettlementRegistryViewProps {
  marshallConfig: any;
  balances: Record<string, string>;
  usdRates: Record<string, number>;
  usdToCadRate: number;
  onBack: () => void;
  settlementAnchor: any;
}

export const PublicSettlementRegistryView: React.FC<PublicSettlementRegistryViewProps> = ({
  marshallConfig,
  balances: _balances,
  usdRates: _usdRates,
  usdToCadRate: _usdToCadRate,
  onBack,
  settlementAnchor: _settlementAnchor
}) => {
  const [activeAddress, setActiveAddress] = useState(String(marshallConfig?.address || ''));
  const [customSearchAddress, setCustomSearchAddress] = useState('');
  const [onChainBalance, setOnChainBalance] = useState<string | null>(null);
  const [balanceStatus, setBalanceStatus] = useState<'NOT_CHECKED' | 'LOADING' | 'AVAILABLE' | 'UNAVAILABLE'>('NOT_CHECKED');
  const [observedAt, setObservedAt] = useState<string | null>(null);
  const [observedBlock, setObservedBlock] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fetchBalance = async () => {
      if (!activeAddress || !ethers.isAddress(activeAddress)) {
        setOnChainBalance(null);
        setBalanceStatus('NOT_CHECKED');
        setError('No valid Ethereum address selected.');
        return;
      }
      setBalanceStatus('LOADING');
      setError(null);
      try {
        const observation = await readEthereumBalance(activeAddress);
        if (cancelled) return;
        const parsed = Number(observation.balance);
        if (!Number.isFinite(parsed) || parsed < 0 || !Number.isSafeInteger(observation.blockNumber)) throw new Error('RPC returned an invalid balance');
        setOnChainBalance(String(observation.balance));
        setObservedBlock(observation.blockNumber);
        setBalanceStatus('AVAILABLE');
        setObservedAt(new Date().toISOString());
      } catch (err: any) {
        if (cancelled) return;
        setOnChainBalance(null);
        setObservedBlock(null);
        setBalanceStatus('UNAVAILABLE');
        setError(err?.message || 'Public RPC balance observation unavailable');
      }
    };
    void fetchBalance();
    return () => { cancelled = true; };
  }, [activeAddress]);

  const handleCustomSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const address = customSearchAddress.trim();
    if (!ethers.isAddress(address)) {
      setError('Please enter a valid Ethereum address.');
      return;
    }
    setActiveAddress(address);
  };

  const handleDownloadPDF = () => {
    if (!activeAddress || balanceStatus !== 'AVAILABLE' || onChainBalance === null) return;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('PUBLIC ETHEREUM BALANCE OBSERVATION', 14, 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('This report is not proof of address ownership, signing authority, bank settlement, or spendability.', 14, 30, { maxWidth: 180 });
    doc.text('Address: ' + activeAddress, 14, 48, { maxWidth: 180 });
    doc.text('Observed ETH balance: ' + onChainBalance, 14, 60);
    doc.text('Observation source: Ethereum public RPC read', 14, 72);
    doc.text('Observed at: ' + (observedAt || 'Not available'), 14, 84);
    doc.text('Ethereum block number: ' + (observedBlock ?? 'Not available'), 14, 90);
    doc.text('Verification scope: balance observation only; no transaction or ownership proof.', 14, 96, { maxWidth: 180 });
    doc.save('public-ethereum-balance-observation.pdf');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white p-4 md:p-8 space-y-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <button onClick={onBack} className="flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-xl bg-slate-800 text-slate-300"><Activity className="w-6 h-6" /></div>
            <div>
              <h1 className="text-xl font-bold">Public Chain Balance Registry</h1>
              <p className="text-xs text-slate-400">Read-only Ethereum RPC observation · no ownership or settlement claims</p>
            </div>
          </div>

          <form onSubmit={handleCustomSearch} className="flex flex-col sm:flex-row gap-2">
            <input value={customSearchAddress} onChange={(event) => setCustomSearchAddress(event.target.value)} placeholder="Enter a public Ethereum address" className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white" />
            <button type="submit" className="rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-3 text-sm font-bold flex items-center justify-center gap-2"><Search className="w-4 h-4" /> Inspect address</button>
          </form>

          <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Selected public address</div>
            <div className="break-all font-mono text-xs text-slate-200">{activeAddress || 'No address selected'}</div>
            <div className="border-t border-slate-800 pt-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Observed ETH balance</div>
                <div className="text-2xl font-bold tabular-nums">{balanceStatus === 'AVAILABLE' ? onChainBalance : balanceStatus === 'LOADING' ? 'Reading…' : 'Unavailable'}</div>
                <div className="text-[10px] text-slate-500">{balanceStatus}{observedAt ? ' · ' + new Date(observedAt).toLocaleString() : ''}{observedBlock !== null ? ' · block ' + observedBlock : ''}</div>
              </div>
              <button onClick={handleDownloadPDF} disabled={balanceStatus !== 'AVAILABLE'} className="rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-4 py-2.5 text-xs font-bold flex items-center gap-2"><Download className="w-4 h-4" /> Export observation</button>
            </div>
            {error && <div className="text-xs text-rose-300">{error}</div>}
          </div>

          <div className="rounded-xl border border-amber-700/40 bg-amber-950/20 p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-300 shrink-0" />
            <p className="text-xs text-slate-300">A public address balance is visible to anyone and does not establish who controls the address. A local registry reference, generated payload, or PDF export is not an on-chain transaction or external bank settlement confirmation.</p>
          </div>

          {activeAddress && (
            <a href={`https://etherscan.io/address/${activeAddress}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-xs text-blue-300 hover:text-blue-200">
              Open public address on Etherscan <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
