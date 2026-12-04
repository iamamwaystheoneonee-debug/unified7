import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Search, Plus, Trash2, ExternalLink, ShieldAlert, Wallet, Check } from 'lucide-react';
import { ethers } from 'ethers';
import { Coin, Holding } from '../types';
import { deriveMarshallAddress } from '../lib/marshall-config';
import BlockchainWalletComponent from './BlockchainWalletComponent';

interface AddressHubProps {
  coins: Coin[];
  holdings: Holding[];
  onAddTransaction: (
    type: 'SEND' | 'RECEIVE',
    symbol: string,
    amount: number,
    fiatAmount: number,
    details: string
  ) => void;
  showToast: (message: string, type: 'success' | 'info' | 'error') => void;
}

interface PublicAddressRecord {
  id: string;
  coinSymbol: string;
  address: string;
  label: string;
  createdAt: number;
  isGenerated: boolean;
}

const LEGACY_ADDRESS_KEY = 'cb_addresses';
const SAFE_ADDRESS_KEY = 'cb_public_watch_addresses';

function sanitizeAddressRecords(raw: string | null): PublicAddressRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item: any) => item && typeof item.address === 'string' && item.address.trim())
      .map((item: any, index: number) => ({
        id: String(item.id || `legacy-watch-${index}`),
        coinSymbol: String(item.coinSymbol || 'UNKNOWN').toUpperCase(),
        address: String(item.address).trim(),
        label: String(item.label || 'Saved public address'),
        createdAt: Number(item.createdAt || Date.now()),
        isGenerated: Boolean(item.isGenerated)
      }));
  } catch {
    return [];
  }
}

function explorerUrl(symbol: string, address: string): string | null {
  switch (symbol.toUpperCase()) {
    case 'BTC': return `https://mempool.space/address/${encodeURIComponent(address)}`;
    case 'SOL': return `https://solscan.io/account/${encodeURIComponent(address)}`;
    case 'XRP': return `https://xrpscan.com/account/${encodeURIComponent(address)}`;
    case 'BNB': return `https://bscscan.com/address/${encodeURIComponent(address)}`;
    case 'ETH':
    case 'USDC':
    case 'USDT':
    case 'LINK':
    case 'OP':
    case 'ARB':
    case 'POL':
      return `https://etherscan.io/address/${encodeURIComponent(address)}`;
    default: return null;
  }
}

export default function AddressHub({ coins, showToast }: AddressHubProps) {
  const [addresses, setAddresses] = useState<PublicAddressRecord[]>(() => {
    const safeSaved = localStorage.getItem(SAFE_ADDRESS_KEY);
    if (safeSaved) return sanitizeAddressRecords(safeSaved);
    const legacySaved = sanitizeAddressRecords(localStorage.getItem(LEGACY_ADDRESS_KEY));
    if (legacySaved.length) return legacySaved;
    return [{
      id: 'addr-preconfigured-eth',
      coinSymbol: 'ETH',
      address: '0x0364981E458b8C6960B49994b1087e466Ef2c412',
      label: 'Preconfigured public address record (unverified)',
      createdAt: Date.now(),
      isGenerated: false
    }];
  });
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [importCoin, setImportCoin] = useState('ETH');
  const [importAddress, setImportAddress] = useState('');
  const [importLabel, setImportLabel] = useState('');
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);

  // Persist only public watch records to a new key; never overwrite legacy records that may contain secrets.
  useEffect(() => {
    localStorage.setItem(SAFE_ADDRESS_KEY, JSON.stringify(addresses));
  }, [addresses]);

  const selectedAddress = useMemo(
    () => addresses.find((item) => item.id === selectedAddressId) || null,
    [addresses, selectedAddressId]
  );

  const filteredAddresses = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    if (!term) return addresses;
    return addresses.filter((item) =>
      item.label.toLowerCase().includes(term) ||
      item.coinSymbol.toLowerCase().includes(term) ||
      item.address.toLowerCase().includes(term)
    );
  }, [addresses, searchQuery]);

  const validatePublicAddress = (address: string, symbol: string): boolean => {
    const value = address.trim();
    switch (symbol.toUpperCase()) {
      case 'ETH':
      case 'USDC':
      case 'USDT':
      case 'BNB':
      case 'POL':
      case 'LINK':
      case 'OP':
      case 'ARB':
        return ethers.isAddress(value);
      case 'BTC':
        return /^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(value);
      case 'SOL':
        return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
      case 'XRP':
        return /^r[0-9a-zA-Z]{24,34}$/.test(value);
      default:
        return value.length > 10;
    }
  };

  const handleImportPublicAddress = (event: React.FormEvent) => {
    event.preventDefault();
    const address = importAddress.trim();
    if (!validatePublicAddress(address, importCoin)) {
      showToast(`Invalid public address format for ${importCoin}.`, 'error');
      return;
    }
    if (addresses.some((item) => item.address.toLowerCase() === address.toLowerCase())) {
      showToast('That public address is already in the watch list.', 'info');
      return;
    }
    const record: PublicAddressRecord = {
      id: `watch-${Date.now()}`,
      coinSymbol: importCoin.toUpperCase(),
      address,
      label: importLabel.trim() || `Public ${importCoin.toUpperCase()} watch address`,
      createdAt: Date.now(),
      isGenerated: false
    };
    setAddresses((current) => [record, ...current]);
    setSelectedAddressId(record.id);
    setImportAddress('');
    setImportLabel('');
    showToast('Public address added to the read-only watch list. Ownership and signing control are not verified.', 'success');
  };

  const copyAddress = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedAddress(address);
      setTimeout(() => setCopiedAddress(null), 1600);
    } catch {
      showToast('Clipboard access unavailable.', 'error');
    }
  };

  const removeWatchRecord = (record: PublicAddressRecord) => {
    setAddresses((current) => current.filter((item) => item.id !== record.id));
    if (selectedAddressId === record.id) setSelectedAddressId(null);
    showToast('Removed from the public watch list. Legacy records and key material were not modified.', 'info');
  };

  const selectedExplorer = selectedAddress ? explorerUrl(selectedAddress.coinSymbol, selectedAddress.address) : null;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-amber-500/30 bg-slate-950 p-5 text-slate-100 space-y-3">
        <div className="flex items-center gap-2"><Wallet className="h-5 w-5 text-amber-300" /><h2 className="text-lg font-black">Public wallet address inventory</h2></div>
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          This panel tracks public addresses only. It does not generate, import, reveal, or store private keys or seed phrases, and a saved address does not prove ownership or signing authority.
        </div>
        <p className="text-xs leading-relaxed text-slate-400">Existing legacy address records are read without overwriting the old storage key. The safe public watch list is stored separately.</p>
      </div>

      <BlockchainWalletComponent
        customAddress={deriveMarshallAddress()}
        onTransactionSuccess={(txHash) => showToast(`User-signed transaction broadcast: ${txHash.slice(0, 10)}…`, 'success')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-950 p-5 text-slate-100 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div><h3 className="text-sm font-bold">Saved public addresses</h3><p className="mt-1 text-[11px] text-slate-500">Read-only watch records; no balances are manually credited.</p></div>
            <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" /><input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search addresses" className="rounded-xl border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-xs text-white outline-none" /></div>
          </div>
          <form onSubmit={handleImportPublicAddress} className="grid grid-cols-1 sm:grid-cols-6 gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
            <select value={importCoin} onChange={(e) => setImportCoin(e.target.value)} className="sm:col-span-1 rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-white">
              {['ETH','BTC','USDC','USDT','BNB','SOL','XRP','POL','LINK','OP','ARB'].map((symbol) => <option key={symbol} value={symbol}>{symbol}</option>)}
            </select>
            <input value={importAddress} onChange={(e) => setImportAddress(e.target.value)} placeholder="Public address only" className="sm:col-span-3 rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs font-mono text-white" />
            <input value={importLabel} onChange={(e) => setImportLabel(e.target.value)} placeholder="Label (optional)" className="sm:col-span-1 rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs text-white" />
            <button type="submit" className="sm:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white"><Plus className="h-3.5 w-3.5" /> Add</button>
          </form>
          <div className="divide-y divide-slate-800">
            {filteredAddresses.length === 0 ? <p className="py-6 text-center text-xs text-slate-500">No public address records found.</p> : filteredAddresses.map((record) => {
              const coin = coins.find((item) => item.symbol.toUpperCase() === record.coinSymbol);
              return (
                <div key={record.id} className="flex items-center justify-between gap-3 py-3">
                  <button type="button" onClick={() => setSelectedAddressId(record.id)} className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-2"><span className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-bold">{record.coinSymbol}</span><span className="truncate text-xs font-bold text-slate-200">{record.label}</span></div>
                    <div className="mt-1 truncate font-mono text-[10px] text-slate-500">{record.address}</div>
                    <div className="mt-1 text-[9px] text-amber-300">Saved public record · ownership not verified</div>
                  </button>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => void copyAddress(record.address)} className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:bg-slate-800" title="Copy public address">{copiedAddress === record.address ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</button>
                    <button type="button" onClick={() => removeWatchRecord(record)} className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:bg-red-950 hover:text-red-300" title="Remove from watch list"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-950 p-5 text-slate-100 space-y-4">
          {selectedAddress ? (
            <>
              <div><div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{selectedAddress.coinSymbol} public address</div><h3 className="mt-1 text-sm font-bold">{selectedAddress.label}</h3></div>
              <div className="break-all rounded-xl border border-slate-800 bg-slate-900 p-3 font-mono text-xs text-slate-300">{selectedAddress.address}</div>
              <p className="text-xs leading-relaxed text-amber-200">Watch-only record. No private key, seed phrase, backup status, or custody claim is available in this panel.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void copyAddress(selectedAddress.address)} className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200">Copy address</button>
                {selectedExplorer && <a href={selectedExplorer} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200"><ExternalLink className="h-3.5 w-3.5" /> View explorer</a>}
              </div>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">Select a public address to inspect its watch record.</div>
          )}
        </section>
      </div>
    </div>
  );
}
