import React, { useState, useMemo } from 'react';
import { X, ArrowUpRight, ArrowDownLeft, CheckCircle2, Copy, RefreshCw, Smartphone, QrCode, Mail, Wallet, Plus, ShieldCheck, ExternalLink, Check, Fuel, Camera } from 'lucide-react';
import { Coin, Holding } from '../types';
import { resolveTokenInfo, UNIVERSAL_TOKEN_REGISTRY } from '../lib/token-network-gas';
import CameraQrScannerModal from './CameraQrScannerModal';

interface SendReceiveModalProps {
  coins: Coin[];
  holdings: Holding[];
  isOpen: boolean;
  onClose: () => void;
  initialAction?: 'send' | 'receive';
  initialSendAmount?: string;
  initialRecipient?: string;
  initialRecipientAddress?: string;
  initialSymbol?: string;
  initialMemo?: string;
  initialAmountBtc?: number;
  onExecuteTransaction: (
    type: 'SEND' | 'RECEIVE',
    symbol: string,
    amount: number | string,
    fiatAmount: number,
    details: string,
    recipientAddress?: string,
    network?: string,
    maxFeeBaseUnits?: string
  ) => boolean | Promise<boolean>;
  onEstimateSend: (symbol: string, amount: string, recipient: string, network: string) => Promise<{ feeBaseUnits: string; feeAsset: string; network: string; accountRentBaseUnits?: string }>;
}

export default function SendReceiveModal({
  coins,
  holdings,
  isOpen,
  onClose,
  initialAction = 'send',
  initialSendAmount,
  initialRecipient,
  initialRecipientAddress,
  initialSymbol,
  initialMemo,
  initialAmountBtc,
  onExecuteTransaction,
  onEstimateSend
}: SendReceiveModalProps) {
  const [action, setAction] = useState<'send' | 'receive'>(initialAction);
  
  // Send States
  const [sendSymbol, setSendSymbol] = useState(initialSymbol || 'BTC');
  const [sendAmount, setSendAmount] = useState(initialSendAmount || '');
  const [recipient, setRecipient] = useState(initialRecipient || '');
  const [isFiat, setIsFiat] = useState(false);
  const [usdcNetwork, setUsdcNetwork] = useState('ethereum');
  const [feeQuote, setFeeQuote] = useState<{ key: string; feeBaseUnits: string; feeAsset: string; network: string; accountRentBaseUnits?: string } | null>(null);
  const [transactionMemo, setTransactionMemo] = useState(initialMemo || '');

  // Update states if props change when opening modal
  React.useEffect(() => {
    if (!isOpen) return;

    setFeeQuote(null);
    setUsdcNetwork('ethereum');
    if (initialAction) setAction(initialAction);
    setSendSymbol(initialSymbol && ['BTC', 'ETH', 'SOL', 'USDC', 'USDT'].includes(initialSymbol) ? initialSymbol : 'BTC');
    setSendAmount(initialSendAmount || '');
    const nextRecipient = initialRecipient || initialRecipientAddress || '';
    setRecipient(nextRecipient);
    if (initialMemo) setTransactionMemo(initialMemo);
    if (typeof initialAmountBtc === 'number' && initialAmountBtc > 0) {
      setIsFiat(false);
      setSendAmount(initialAmountBtc.toString());
    }
  }, [isOpen, initialAction, initialSymbol, initialSendAmount, initialRecipient, initialRecipientAddress, initialMemo, initialAmountBtc]);

  // Receive States
  const [receiveSymbol, setReceiveSymbol] = useState(initialSymbol || 'BTC');

  // Transaction Status
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);

  const handleCameraScanSuccess = (data: { address: string; amount?: number; currency?: string; memo?: string }) => {
    if (data.address) {
      setRecipient(data.address);
    }
    if (data.currency && coins.some(c => c.symbol === data.currency)) {
      setSendSymbol(data.currency);
    }
    if (data.amount && data.amount > 0) {
      setIsFiat(false);
      setSendAmount(data.amount.toString());
    }
    if (data.memo) {
      setTransactionMemo(data.memo);
    }
  };

  // Derive coins map
  const coinPriceMap = useMemo(() => {
    const map: Record<string, number> = {};
    coins.forEach(c => { map[c.symbol] = c.price; });
    return map;
  }, [coins]);

  // Derive user gas balances
  const allAvailableTokens = useMemo(() => {
    const set = new Set<string>();
    coins.forEach(c => set.add(c.symbol));
    Object.keys(UNIVERSAL_TOKEN_REGISTRY).forEach(sym => set.add(sym));
    return Array.from(set);
  }, [coins]);

  if (!isOpen) return null;

  const currentCoin = coins.find((c) => c.symbol === (action === 'send' ? sendSymbol : receiveSymbol)) || {
    symbol: action === 'send' ? sendSymbol : receiveSymbol,
    name: action === 'send' ? sendSymbol : receiveSymbol,
    price: coinPriceMap[action === 'send' ? sendSymbol : receiveSymbol] || 1,
    change24h: 0,
    volume24h: 0,
    marketCap: 0,
    high24h: 0,
    low24h: 0
  };


  // Calculate fiat to crypto conversion
  const sendAmountNum = parseFloat(sendAmount) || 0;
  const currentCoinPrice = currentCoin.price || 1;
  const convertedCryptoAmount = isFiat ? sendAmountNum / currentCoinPrice : sendAmountNum;
  const convertedFiatAmount = isFiat ? sendAmountNum : sendAmountNum * currentCoinPrice;

  const receiveTokenInfo = resolveTokenInfo(receiveSymbol);
  const sendNetwork = sendSymbol === 'BTC' ? 'bitcoin' : sendSymbol === 'SOL' ? 'solana' : sendSymbol === 'USDC' ? usdcNetwork : 'ethereum';
  const sendPrecision = sendSymbol === 'ETH' ? 18 : sendSymbol === 'BTC' ? 8 : sendSymbol === 'SOL' ? 9 : 6;
  const exactAmount = isFiat ? convertedCryptoAmount.toFixed(Math.min(sendPrecision, 12)) : sendAmount.trim();
  const quoteKey = JSON.stringify([sendSymbol, sendNetwork, exactAmount, recipient.trim()]);
  const currentQuote = feeQuote?.key === quoteKey ? feeQuote : null;

  // Render a wallet address based on the selected receive coin
  const getWalletAddress = (symbol: string) => {
    const token = resolveTokenInfo(symbol);

    // Solana deposit addresses must be explicitly configured; do not reuse an
    // imported/localStorage exchange account or token mint as a personal receive address.
    if (token.network.includes('Solana')) {
      const configuredAddress = (import.meta as any).env?.VITE_MARSHALL_SOLANA_ADDRESS || '';
      return configuredAddress.trim();
    }

    // Check Address Hub / LocalStorage first for user-owned addresses
    try {
      const savedAddrs = localStorage.getItem('cb_addresses');
      if (savedAddrs) {
        const parsed = JSON.parse(savedAddrs);
        const match = parsed.find((a: any) => a.coinSymbol === symbol || (symbol === 'BTC' && a.coinSymbol === 'BTC'));
        if (match && match.address) return match.address;
      }
    } catch (e) {}

    // Fallback to Environment Variables
    if (symbol === 'BTC') {
      return (import.meta as any).env?.VITE_MARSHALL_BTC_ADDRESS || '';
    }

    if (token.network.includes('Ethereum') || token.network.includes('EVM') || symbol === 'ETH' || symbol === 'USDC' || symbol === 'USDF') {
      return (import.meta as any).env?.VITE_MARSHALL_ADDRESS || '';
    }

    return '';
  };

  const handleSendSubmit = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (sendAmountNum <= 0 || !recipient.trim()) {
      setErrorMsg('Enter a valid amount and recipient address.');
      return;
    }

    setLoading(true);
    try {
      if (!currentQuote) {
        const quote = await onEstimateSend(sendSymbol, exactAmount, recipient.trim(), sendNetwork);
        setFeeQuote({ ...quote, key: quoteKey });
        return;
      }
      setFeeQuote(null);
      const submitted = await onExecuteTransaction(
        'SEND', sendSymbol, exactAmount, convertedFiatAmount,
        `Transfer of ${exactAmount} ${sendSymbol} on ${currentQuote.network}`,
        recipient.trim(), sendNetwork, currentQuote.feeBaseUnits
      );
      if (submitted) {
        setSuccessMsg('Transfer submitted. Awaiting on-chain confirmation.');
        setSendAmount('');
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Fee estimate unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyAddress = () => {
    const address = getWalletAddress(receiveSymbol);
    if (!address) return;
    navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Record an incoming deposit for the selected asset
  const handleRecordDeposit = (depositAmount: number) => {
    setLoading(true);
    setTimeout(() => {
      const valueUSD = depositAmount * (currentCoin.price || 1);
      const detailsMsg = `Received external blockchain deposit of ${depositAmount} ${receiveSymbol} on ${receiveTokenInfo.network}`;
      onExecuteTransaction(
        'RECEIVE',
        receiveSymbol,
        depositAmount,
        valueUSD,
        detailsMsg
      );
      setLoading(false);
      setSuccessMsg(`Successfully confirmed deposit of ${depositAmount} ${receiveSymbol} ($${valueUSD.toFixed(2)}) on ${receiveTokenInfo.network}!`);
    }, 1000);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" id="send-receive-modal">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-xs" onClick={onClose} />

      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative transform overflow-hidden rounded-2xl bg-white p-6 shadow-2xl transition-all w-full max-w-lg animate-slide-up border border-gray-100">
          
          {/* Header */}
          <div className="flex justify-between items-center border-b border-gray-100 pb-3 mb-4">
            <div className="flex bg-gray-100 p-1 rounded-xl">
              <button
                onClick={() => {
                  setAction('send');
                  setSuccessMsg(null);
                  setErrorMsg(null);
                }}
                className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  action === 'send' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                Send Crypto
              </button>
              <button
                onClick={() => {
                  setAction('receive');
                  setSuccessMsg(null);
                  setErrorMsg(null);
                }}
                className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  action === 'receive' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                Receive Crypto
              </button>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          {successMsg ? (
            <div className="flex flex-col items-center justify-center text-center py-6 space-y-4">
              <CheckCircle2 className="h-14 w-14 text-emerald-500" />
              <div>
                <h4 className="text-base font-bold text-gray-900">Transfer submitted</h4>
                <p className="text-xs text-gray-500 mt-2 max-w-sm">{successMsg}</p>
              </div>
              <button
                onClick={() => setSuccessMsg(null)}
                className="px-6 py-2 bg-[#0052FF] hover:bg-blue-700 text-white text-xs sm:text-sm font-bold rounded-lg cursor-pointer transition-colors"
              >
                New transfer
              </button>
            </div>
          ) : action === 'send' ? (
            /* SEND CRYPTO PANEL */
            <div className="space-y-4">
              {/* Asset selection */}
              <div className="space-y-1.5">
                <label htmlFor="wallet-send-asset" className="text-[10px] font-bold text-gray-400 uppercase block">Asset</label>
                <select
                  id="wallet-send-asset"
                  value={sendSymbol}
                  onChange={(e) => setSendSymbol(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 text-gray-800 text-xs sm:text-sm font-semibold px-3 py-2 rounded-xl focus:outline-none cursor-pointer"
                >
                  {['BTC', 'ETH', 'SOL', 'USDC', 'USDT'].map((symbol) => (
                    <option key={symbol} value={symbol}>{resolveTokenInfo(symbol).name} ({symbol})</option>
                  ))}
                </select>
                
                {sendSymbol === 'USDC' && (
                  <label className="block text-xs font-bold">
                    Network
                    <select value={usdcNetwork} onChange={(event) => setUsdcNetwork(event.target.value)} className="mt-1 block w-full rounded-lg border p-2">
                      <option value="ethereum">Ethereum</option>
                      <option value="solana">Solana</option>
                    </select>
                  </label>
                )}
              </div>

              {/* Recipient info & Auto Network Recognition */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-gray-400 uppercase block">Recipient address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4.5 w-4.5 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Enter the recipient wallet address"
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 text-gray-800 text-xs font-mono pl-10 pr-10 py-2.5 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#0052FF]"
                  />
                  <button
                    type="button"
                    onClick={() => setIsCameraScannerOpen(true)}
                    className="absolute right-2 top-2 p-1.5 bg-gray-200 hover:bg-[#0052FF] hover:text-white text-gray-600 rounded-lg cursor-pointer transition-colors"
                    title="Scan QR Code with Camera"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Amount input */}
              <div className="border border-gray-200 rounded-xl p-4 bg-gray-50/50">
                <div className="flex justify-between items-center">
                  <div className="flex-1">
                    <label className="text-[10px] font-bold text-gray-400 uppercase block mb-1">Send Amount</label>
                    <div className="flex items-center">
                      {isFiat && <span className="text-xl font-bold text-gray-500 mr-0.5">$</span>}
                      <input
                        type="number"
                        placeholder="0.00"
                        value={sendAmount}
                        onChange={(e) => setSendAmount(e.target.value)}
                        className="w-full bg-transparent text-2xl font-extrabold text-gray-900 border-none outline-none focus:ring-0 p-0 font-mono"
                      />
                    </div>
                    <span className="text-xs text-gray-400 mt-1 block">
                      {isFiat
                        ? `≈ ${convertedCryptoAmount.toFixed(6)} ${sendSymbol}`
                        : `≈ $${convertedFiatAmount.toFixed(2)} USD`}
                    </span>
                  </div>
                  <button
                    onClick={() => setIsFiat(!isFiat)}
                    className="p-2 bg-white border border-gray-100 rounded-full text-gray-500 hover:text-gray-900 cursor-pointer shadow-xs"
                    title="Toggle Fiat / Crypto input"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {currentQuote && (
                <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs">
                  <Fuel className="h-4 w-4 text-orange-500" />
                  Estimated network cost: {currentQuote.feeBaseUnits} {currentQuote.feeAsset === 'ETH' ? 'wei' : currentQuote.feeAsset === 'BTC' ? 'satoshis' : 'lamports'} on {currentQuote.network}
                  {currentQuote.accountRentBaseUnits && currentQuote.accountRentBaseUnits !== '0' && ` (includes ${currentQuote.accountRentBaseUnits} lamports for the recipient token account)`}
                </div>
              )}

              {errorMsg && (
                <p className="text-xs text-red-600 font-semibold bg-red-50 p-2.5 rounded-lg border border-red-100">
                  {errorMsg}
                </p>
              )}

              <button
                onClick={handleSendSubmit}
                disabled={loading}
                className="w-full py-3 bg-[#0052FF] hover:bg-blue-700 disabled:bg-gray-300 text-white font-bold rounded-xl transition-colors text-center text-sm cursor-pointer shadow-sm"
              >
                {loading ? 'Waiting for wallet service…' : currentQuote ? `Submit ${sendSymbol} transfer` : 'Estimate fee'}
              </button>
            </div>
          ) : (
            /* RECEIVE CRYPTO PANEL */
            <div className="space-y-4 flex flex-col items-center text-center">
              <div className="w-full space-y-1.5 text-left">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold text-gray-400 uppercase block">Select Asset to Receive</label>
                  <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded border border-emerald-200/60 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-600" />
                    {receiveTokenInfo.legitimacyBadge}
                  </span>
                </div>
                <select
                  value={receiveSymbol}
                  onChange={(e) => setReceiveSymbol(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 text-gray-800 text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl focus:outline-none cursor-pointer"
                >
                  {allAvailableTokens.map((sym) => {
                    const token = resolveTokenInfo(sym);
                    return (
                      <option key={sym} value={sym}>
                        {token.name} ({sym}) • {token.network}
                      </option>
                    );
                  })}
                </select>
                
                {/* Linked Contract Address */}
                <div className="p-2.5 bg-slate-900 text-slate-100 rounded-xl flex items-center justify-between text-[11px] font-mono text-left shadow-inner">
                  <div className="truncate mr-2">
                    <span className="text-slate-400 block text-[9px] uppercase font-sans font-bold">Contract / Protocol Identifier</span>
                    <span className="text-blue-300 font-semibold">{receiveTokenInfo.contractAddress}</span>
                  </div>
                  <a
                    href={receiveTokenInfo.explorerTokenUrl || receiveTokenInfo.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs bg-slate-800 hover:bg-slate-700 text-blue-400 px-2 py-1 rounded flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <span>Explorer</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* QR Code display */}
              <div className="bg-white p-4 border border-gray-100 rounded-2xl shadow-sm">
                <div className="w-40 h-40 bg-gray-50 flex items-center justify-center rounded-xl border border-dashed border-gray-200 relative">
                  <QrCode className="h-28 w-28 text-gray-900" />
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#0052FF] border-2 border-white flex items-center justify-center text-white text-[10px] font-bold shadow-sm">
                    C
                  </div>
                </div>
              </div>

              {/* Secure Address Copy section */}
              <div className="w-full">
                <span className="text-[10px] font-bold text-gray-400 uppercase block mb-1 text-left">Your {receiveSymbol} Deposit Address ({receiveTokenInfo.network})</span>
                <div className="flex bg-gray-50 p-2 rounded-xl border border-gray-200 items-center justify-between">
                  <p className="text-[11px] text-gray-700 font-mono font-semibold truncate flex-1 px-2 text-left">
                    {getWalletAddress(receiveSymbol) || 'No verified deposit address configured'}
                  </p>
                  <button
                    onClick={handleCopyAddress}
                    disabled={!getWalletAddress(receiveSymbol)}
                    className="p-1.5 bg-white hover:bg-gray-100 rounded-lg text-gray-600 hover:text-gray-900 transition-all border border-gray-200 cursor-pointer shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Copy wallet address"
                  >
                    {copied ? <span className="text-[10px] text-emerald-600 font-bold px-1">Copied!</span> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="w-full pt-4 border-t border-gray-100 mt-2 text-center">
                <span className="text-[10px] font-bold text-gray-400 uppercase block mb-2">Live Deposit Status</span>
                <p className="text-[11px] text-gray-500 leading-relaxed px-4">
                  {getWalletAddress(receiveSymbol) ? `Only send ${receiveSymbol} to the configured address above. Deposit detection and confirmation status must be verified by the connected chain indexer.` : 'Deposits are disabled until a verified wallet address is configured for this network. Do not send funds to an unverified address.'}
                </p>
                <div className="mt-3">
                  <a
                    href={receiveTokenInfo.explorerUrl || `https://etherscan.io/address/${getWalletAddress(receiveSymbol)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-[11px] font-bold text-gray-700 hover:bg-gray-100 transition-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#0052FF]" />
                    <span>Track Inbound via Explorer</span>
                  </a>
                </div>
              </div>

            </div>
          )}
        </div>
      </div>

      {/* Live Camera WebRTC Scanner Modal */}
      <CameraQrScannerModal
        isOpen={isCameraScannerOpen}
        onClose={() => setIsCameraScannerOpen(false)}
        onScanSuccess={handleCameraScanSuccess}
        title="Scan Recipient or ATM QR Code"
        instruction="Hold your camera up to any Bitcoin, EVM, or Solana QR code to automatically fill recipient and transfer details."
      />
    </div>
  );
}
