import React, { useState } from 'react';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Lock,
  Globe,
  Key,
  Copy,
  Download,
  Terminal,
  Activity,
  Building2,
  Sparkles,
  ExternalLink,
  Cpu,
  Share2,
  Check,
  FileCheck,
  Zap,
  Coins,
  ChevronRight,
  ShieldAlert
} from 'lucide-react';
import { ethers } from 'ethers';

interface RealtimeProofModalProps {
  isOpen: boolean;
  onClose: () => void;
  userName: string;
  userEmail: string;
  netWorth: number;
  liveCashBalance: number;
  showToast: (msg: string, type: 'success' | 'error' | 'info') => void;
  primaryAddress?: string;
  marshallConfig?: any;
}

export const RealtimeProofModal: React.FC<RealtimeProofModalProps> = ({
  isOpen,
  onClose,
  userName,
  userEmail,
  netWorth,
  liveCashBalance,
  showToast,
  primaryAddress = (import.meta as any).env?.VITE_MARSHALL_ADDRESS || '',
}) => {
  const [activeTab, setActiveTab] = useState<'signature' | 'verifier' | 'apis' | 'merkle'>('signature');
  const [isVerifyingApis, setIsVerifyingApis] = useState(false);
  const [auditLogs, setAuditLogs] = useState<string[]>([]);
  const [apiStatus, setApiStatus] = useState<{
    wise: 'connected' | 'checking' | 'error';
    coinbase: 'connected' | 'checking' | 'error';
    ledger: 'verified' | 'checking' | 'error';
    ethereumRpc: 'connected' | 'checking' | 'error';
    blockNumber: number;
    latencyMs: number;
  }>({
    wise: 'error',
    coinbase: 'error',
    ledger: 'error',
    ethereumRpc: 'error',
    blockNumber: 0,
    latencyMs: 0
  });

  const defaultChallengeText = `Wallet-control challenge for address ${primaryAddress || 'not specified'}. An EVM wallet signature proves control of the signing address only; it does not prove control of a Bitcoin address or certify balances, bank accounts, custody, or reserves. Timestamp: ${new Date().toISOString()}`;

  const [challengeText, setChallengeText] = useState(defaultChallengeText);
  const [signatureResult, setSignatureResult] = useState<{
    hash: string;
    signature: string;
    signer: string;
    recoveredAddress: string;
    isRecoveredValid: boolean;
    timestamp: string;
  } | null>(null);

  // Verifier tool inputs
  const [verifyMsgInput, setVerifyMsgInput] = useState('');
  const [verifySigInput, setVerifySigInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    recovered: string;
    matches: boolean;
    checkedAt: string;
  } | null>(null);

  // Sign only after an explicit user click through the connected wallet provider.
  // Never read or store a private key in browser localStorage.
  const handleGenerateSignature = async () => {
    try {
      const ethereum = (window as any).ethereum;
      if (!ethereum) {
        showToast('No browser wallet provider is connected. No private key was read or used.', 'error');
        return;
      }
      const provider = new ethers.BrowserProvider(ethereum);
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      const sig = await signer.signMessage(challengeText);
      const recovered = ethers.verifyMessage(challengeText, sig);
      const hash = ethers.hashMessage(challengeText);
      const matchesSigner = recovered.toLowerCase() === signerAddress.toLowerCase();
      const matchesTarget = !primaryAddress || signerAddress.toLowerCase() === primaryAddress.toLowerCase();
      const validForTarget = matchesSigner && matchesTarget;

      setSignatureResult({
        hash,
        signature: sig,
        signer: signerAddress,
        recoveredAddress: recovered,
        isRecoveredValid: validForTarget,
        timestamp: new Date().toISOString()
      });
      setVerifyMsgInput(challengeText);
      setVerifySigInput(sig);
      setVerifyResult({
        recovered,
        matches: validForTarget,
        checkedAt: new Date().toLocaleTimeString()
      });

      if (validForTarget) {
        showToast('Wallet signature verified for the configured address. This does not verify balances or reserves.', 'success');
      } else if (!matchesTarget) {
        showToast('The connected wallet does not match the configured address. Ownership of that address is not proven.', 'error');
      } else {
        showToast('Wallet signature could not be validated.', 'error');
      }
    } catch (err) {
      setSignatureResult(null);
      showToast(err instanceof Error ? err.message : 'Wallet signing failed or was rejected.', 'error');
    }
  };

  const handleTestManualVerify = () => {
    try {
      if (!verifyMsgInput || !verifySigInput) {
        showToast('Please enter both challenge message and signature', 'error');
        return;
      }
      let recovered = '';
      try {
        recovered = ethers.verifyMessage(verifyMsgInput, verifySigInput);
      } catch {
        const textBytes = ethers.toUtf8Bytes(verifyMsgInput);
        const hash = ethers.keccak256(textBytes);
        recovered = ethers.recoverAddress(hash, verifySigInput);
      }
      const expected = signatureResult ? signatureResult.signer : primaryAddress;
      const matches = recovered.toLowerCase() === expected.toLowerCase();

      setVerifyResult({
        recovered,
        matches,
        checkedAt: new Date().toLocaleTimeString()
      });

      if (matches) {
        showToast('Signature recovery matches the expected address; this is not proof of funds.', 'success');
      } else {
        showToast('Signature mismatch or invalid signer key.', 'error');
      }
    } catch (err) {
      showToast('Invalid signature format or corrupted payload.', 'error');
    }
  };

  // No Wise, Coinbase, ledger, or Ethereum provider-specific verification adapter
  // is connected to this modal. Never synthesize a successful handshake or block height.
  const handleCheckApis = async () => {
    setIsVerifyingApis(true);
    setApiStatus({
      wise: 'error',
      coinbase: 'error',
      ledger: 'error',
      ethereumRpc: 'error',
      blockNumber: 0,
      latencyMs: 0
    });
    setAuditLogs([
      `[${new Date().toLocaleTimeString()}] Provider checks not performed: no authenticated Wise, Coinbase custody, ledger-integrity, or Ethereum RPC verifier is wired to this screen.`,
      `[${new Date().toLocaleTimeString()}] No block height, API latency, custody status, or ledger match is asserted.`
    ]);
    setIsVerifyingApis(false);
    showToast('Provider verification is unavailable. No successful API handshake is being claimed.', 'info');
  };

  const handleCopyProof = () => {
    if (!signatureResult) {
      showToast('Connect a wallet and sign the challenge first.', 'error');
      return;
    }
    const proofText = JSON.stringify({
      evidenceType: 'WALLET_SIGNATURE_ONLY',
      challengeMessage: challengeText,
      messageHash: signatureResult.hash,
      signature: signatureResult.signature,
      signerAddress: signatureResult.signer,
      recoveredAddress: signatureResult.recoveredAddress,
      signatureMatchesConfiguredAddress: signatureResult.isRecoveredValid,
      signedAt: signatureResult.timestamp,
      bitcoinBalance: 'NOT_PROVIDED',\n      bitcoinOwnershipProof: 'NOT_PROVIDED',
      bankBalances: 'NOT_PROVIDED',
      custodyEvidence: 'NOT_PROVIDED',
      ledgerReconciliation: 'NOT_PERFORMED',
      merkleRoot: null,
      limitations: 'A valid signature demonstrates control of the signing address at signing time only. It does not prove asset balances, legal ownership, custody, or reserves.'
    }, null, 2);
    navigator.clipboard.writeText(proofText);
    showToast('Wallet-signature evidence copied. No balance or reserve proof is included.', 'success');
  };

  const handleCopyShareableUrl = () => {
    const shareUrl = `${window.location.origin}/#public-registry?owner=${encodeURIComponent(
      userName || 'Marcel Laframboise'
    )}&proof=${signatureResult?.hash.substring(0, 16)}`;
    navigator.clipboard.writeText(shareUrl);
    showToast('Public Shareable Proof Link copied to clipboard!', 'success');
  };

  const handleDownloadAttestation = () => {
    if (!signatureResult) {
      showToast('Connect a wallet and sign the challenge first.', 'error');
      return;
    }
    const proofData = {
      documentTitle: 'WALLET ADDRESS CONTROL SIGNATURE RECORD — NOT PROOF OF FUNDS',
      issuer: 'User-generated evidence; no third-party attestation',
      generatedAt: new Date().toISOString(),
      accountPrincipal: {
        displayName: userName || null,
        displayEmail: userEmail || null,
        configuredAddress: primaryAddress || null,
        signingAddress: signatureResult.signer
      },
      signatureEvidence: {
        message: challengeText,
        messageHash: signatureResult.hash,
        signature: signatureResult.signature,
        recoveredAddress: signatureResult.recoveredAddress,
        matchesConfiguredAddress: signatureResult.isRecoveredValid,
        signedAt: signatureResult.timestamp
      },
      financialBalances: null,
      bitcoinUtxoProof: null,
      custodyProof: null,
      applicationLedgerReconciliation: null,
      merkleRoot: null,
      verificationStatus: 'SIGNATURE_ONLY_BALANCES_AND_CUSTODY_NOT_VERIFIED'
    };

    const blob = new Blob([JSON.stringify(proofData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Wallet_Signature_Evidence_Not_Proof_Of_Funds_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Downloaded wallet-signature evidence only. No funds or custody attestation is included.', 'success');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-md z-[100] flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl max-w-3xl w-full p-5 sm:p-7 shadow-2xl border border-slate-100 space-y-5 relative animate-in zoom-in-95 duration-150 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-3 bg-emerald-500/10 text-emerald-600 rounded-2xl border border-emerald-500/20">
              <ShieldCheck className="h-6 w-6 text-emerald-600" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-lg font-black text-slate-900 tracking-tight">
                  Wallet-control signature challenge (not proof of funds)
                </h2>
                <span className="bg-amber-50 text-amber-800 text-[10px] font-black px-2 py-0.5 rounded-full border border-amber-200 flex items-center space-x-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 mr-1"></span>
                  NOT A BALANCE VERIFICATION
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                An EVM wallet signature can demonstrate control of the signing address only. It does not prove Bitcoin key control or verify balances, bank accounts, custody, or reserves.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex bg-slate-100 p-1 rounded-2xl space-x-1 shrink-0">
          <button
            onClick={() => setActiveTab('signature')}
            className={`flex-1 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
              activeTab === 'signature'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Key className="h-3.5 w-3.5" />
            <span>ECDSA Proof</span>
          </button>
          <button
            onClick={() => setActiveTab('verifier')}
            className={`flex-1 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
              activeTab === 'verifier'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <FileCheck className="h-3.5 w-3.5" />
            <span>Live Key Verifier</span>
          </button>
          <button
            onClick={() => setActiveTab('apis')}
            className={`flex-1 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
              activeTab === 'apis'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Provider status</span>
          </button>
          <button
            onClick={() => setActiveTab('merkle')}
            className={`flex-1 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
              activeTab === 'merkle'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>Ledger integrity status</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="overflow-y-auto pr-1 space-y-4 flex-1">
          {/* TAB 1: ECDSA Signature Proof */}
          {activeTab === 'signature' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Asset Valuation Overview */}
              <div className="bg-slate-900 text-white p-4 sm:p-5 rounded-2xl space-y-3 relative overflow-hidden shadow-md">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                      Sovereign Cryptographic Challenge
                    </span>
                  </div>
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-mono border border-emerald-500/30">
                    ECDSA secp256k1
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                  <div>
                    <span className="text-[10px] font-extrabold text-slate-400 uppercase">
                      App-reported net worth (unverified)
                    </span>
                    <p className="text-lg font-black text-emerald-400 font-mono">
                      ${netWorth.toLocaleString()} USD
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] font-extrabold text-slate-400 uppercase">
                      App-reported cash (unverified)
                    </span>
                    <p className="text-lg font-black text-blue-400 font-mono">
                      ${liveCashBalance.toLocaleString()} USD
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed font-medium">
                  If valid, this signature demonstrates control of the connected signing address at the time of signing only. It does not certify the app-reported balances or associated reserves.
                </p>

                {/* Challenge text editor */}
                <div className="space-y-1.5 pt-1">
                  <label className="block text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                    Wallet-control challenge
                  </label>
                  <textarea
                    value={challengeText}
                    onChange={(e) => setChallengeText(e.target.value)}
                    rows={2}
                    className="w-full bg-slate-950 text-slate-200 border border-slate-800 rounded-xl p-2.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <div className="flex items-center justify-between">
                    <button
                      onClick={handleGenerateSignature}
                      className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Re-Sign Challenge Message
                    </button>
                    <span className="text-[10px] text-slate-400 font-mono">
                      Signed: {signatureResult?.timestamp ? new Date(signatureResult.timestamp).toLocaleTimeString() : ''}
                    </span>
                  </div>
                </div>

                {/* Signature Output */}
                {signatureResult && (
                  <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2 font-mono text-[11px]">
                    <div className="flex justify-between items-center text-slate-400 border-b border-slate-800 pb-1.5">
                      <span>Keccak256 Message Hash:</span>
                      <span className="text-emerald-400 font-bold text-[11px]">
                        {signatureResult.hash.substring(0, 20)}...
                      </span>
                    </div>

                    <div className="flex justify-between items-center text-slate-400">
                      <span>ECDSA Signature Payload:</span>
                      <span className="text-blue-300 truncate max-w-[260px] text-[10px]">
                        {signatureResult.signature}
                      </span>
                    </div>

                    <div className="flex justify-between items-center text-slate-400 border-t border-slate-800 pt-1.5 text-[10px]">
                      <span>Authorized Public Key Signer:</span>
                      <span className="text-slate-200 font-bold">{signatureResult.signer}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: Live Key Verifier Tool */}
          {activeTab === 'verifier' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center">
                    <FileCheck className="h-4 w-4 text-emerald-600 mr-1.5" />
                    Public Key Recovery Verification Suite
                  </h3>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
                    ethers.recoverAddress()
                  </span>
                </div>

                <p className="text-xs text-slate-600">
                  Any auditor can independently verify this signature on-chain or locally using standard Ethereum cryptography tools. Test public key recovery below:
                </p>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                      Message Payload
                    </label>
                    <textarea
                      value={verifyMsgInput}
                      onChange={(e) => setVerifyMsgInput(e.target.value)}
                      rows={2}
                      className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs font-mono text-slate-800 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                      ECDSA Signature String
                    </label>
                    <input
                      type="text"
                      value={verifySigInput}
                      onChange={(e) => setVerifySigInput(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs font-mono text-slate-800 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <button
                    onClick={handleTestManualVerify}
                    className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center space-x-2 shadow-xs"
                  >
                    <Zap className="h-4 w-4 text-emerald-400" />
                    <span>Run Cryptographic Public Key Recovery</span>
                  </button>
                </div>

                {verifyResult && (
                  <div
                    className={`p-3.5 rounded-xl border font-mono text-xs space-y-1.5 ${
                      verifyResult.matches
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : 'bg-red-50 border-red-200 text-red-950'
                    }`}
                  >
                    <div className="flex justify-between items-center font-bold">
                      <span className="flex items-center">
                        {verifyResult.matches ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 mr-1.5" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 text-red-600 mr-1.5" />
                        )}
                        {verifyResult.matches ? 'SIGNATURE ADDRESS MATCH' : 'SIGNATURE MISMATCH'}
                      </span>
                      <span className="text-[10px] text-slate-500">Checked at {verifyResult.checkedAt}</span>
                    </div>
                    <div className="text-[11px] pt-1">
                      <span className="text-slate-500">Recovered Address:</span>{' '}
                      <code className="font-bold text-slate-900">{verifyResult.recovered}</code>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: Live API Connections */}
          {activeTab === 'apis' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="flex justify-between items-center">
                <h3 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">
                  Provider integration status (not independently verified)
                </h3>
                <button
                  onClick={handleCheckApis}
                  disabled={isVerifyingApis}
                  className="text-xs font-bold text-emerald-600 hover:underline flex items-center cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 mr-1 ${isVerifyingApis ? 'animate-spin' : ''}`}
                  />
                  Show unverified status
                </button>
              </div>

              {/* Service Cards */}
              <div className="space-y-2">
                {/* Wise Bank API Card */}
                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="p-2 bg-emerald-100 text-emerald-800 rounded-xl font-bold text-xs">
                      WISE
                    </div>
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <h4 className="text-xs font-extrabold text-slate-900">
                          Wise Multi-Currency Banking API
                        </h4>
                        <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-1.5 rounded">
                          Profile not verified
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Connector status not verified • app-reported cash ${liveCashBalance.toLocaleString()} USD
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>NOT VERIFIED</span>
                  </div>
                </div>

                {/* Coinbase Pro API Card */}
                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="p-2 bg-blue-100 text-[#0052FF] rounded-xl font-bold text-xs">
                      CB
                    </div>
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <h4 className="text-xs font-extrabold text-slate-900">
                          Coinbase Institutional Custody API
                        </h4>
                        <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-1.5 rounded">
                          Custody credential not connected
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        No authenticated custody or market-data handshake is reported by this screen.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>NOT VERIFIED</span>
                  </div>
                </div>

                {/* Ethereum RPC Node */}
                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="p-2 bg-indigo-100 text-indigo-800 rounded-xl font-bold text-xs">
                      ETH
                    </div>
                    <div>
                      <div className="flex items-center space-x-1.5">
                        <h4 className="text-xs font-extrabold text-slate-900">
                          Ethereum Mainnet RPC Node
                        </h4>
                        <span className="text-[10px] bg-indigo-100 text-indigo-800 font-bold px-1.5 rounded font-mono">
                          {apiStatus.blockNumber > 0 ? `Block #${apiStatus.blockNumber}` : 'Block not queried'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Configured address <code className="font-mono text-slate-700">{primaryAddress ? `${primaryAddress.substring(0, 10)}...` : 'not configured'}</code> · no RPC query performed
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>NOT VERIFIED</span>
                  </div>
                </div>
              </div>

              {/* Terminal Audit Log Console */}
              <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-2 font-mono text-[11px]">
                <div className="flex items-center justify-between text-slate-400 border-b border-slate-800 pb-1">
                  <span className="flex items-center text-emerald-400 font-bold">
                    <Terminal className="h-3.5 w-3.5 mr-1.5" />
                    Local status log — no live audit stream
                  </span>
                  <span className="text-[10px] text-slate-500">No live socket connected</span>
                </div>
                <div className="space-y-1 text-slate-300 max-h-28 overflow-y-auto pr-1">
                  {auditLogs.map((log, index) => (
                    <div key={index} className="text-[10px] leading-tight text-slate-300">
                      {log}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Merkle Tree & SQL Ledger Integrity */}
          {activeTab === 'merkle' && (
            <div className="space-y-3 animate-in fade-in duration-150">
              <div className="bg-slate-950 text-white p-4 rounded-2xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-extrabold text-slate-300 flex items-center">
                    <Terminal className="h-4 w-4 text-emerald-400 mr-2" />
                    Double-Entry SQL Ledger Cryptographic Hash
                  </span>
                  <span className="text-[10px] text-emerald-400 font-mono font-bold">
                    NOT VERIFIED
                  </span>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  This screen does not currently compute a Merkle tree from the ledger's actual entries. No Merkle root, zero-discrepancy result, or tamper-detection guarantee is asserted.
                </p>

                <div className="p-3 bg-slate-900 rounded-xl font-mono text-[11px] text-slate-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Merkle Root Hash:</span>
                    <span className="text-emerald-400 font-bold">
                      NOT GENERATED FROM LEDGER ENTRIES
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Report generated at:</span>
                    <span className="text-slate-300">{new Date().toISOString()}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Email-derived display hash (not identity proof):</span>
                    <span className="text-blue-300">
                      0x{userEmail ? ethers.keccak256(ethers.toUtf8Bytes(userEmail)).substring(2, 18) : 'e23a9b...'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center border-t border-slate-800 pt-1.5">
                    <span className="text-slate-400">Ledger Discrepancy:</span>
                    <span className="text-emerald-400 font-bold">NOT CALCULATED</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-slate-100 shrink-0">
          <button
            type="button"
            onClick={handleCopyShareableUrl}\n            disabled={!signatureResult}
            className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center space-x-2"
          >
            <Share2 className="h-4 w-4 text-slate-600" />
            <span>Copy Shareable URL</span>
          </button>
          <button
            type="button"
            onClick={handleCopyProof}\n            disabled={!signatureResult}
            className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center space-x-2"
          >
            <Copy className="h-4 w-4 text-slate-600" />
            <span>Copy signature-only JSON</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadAttestation}\n            disabled={!signatureResult}
            className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-all shadow-md shadow-emerald-600/20 cursor-pointer flex items-center justify-center space-x-2"
          >
            <Download className="h-4 w-4" />
            <span>Download signature-only JSON</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default RealtimeProofModal;

