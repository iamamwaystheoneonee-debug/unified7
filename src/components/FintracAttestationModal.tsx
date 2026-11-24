import React, { useState } from 'react';
import { 
  X, Printer, Download, ShieldCheck, CheckCircle2, FileSpreadsheet, 
  FileCode, KeyRound, Landmark, ExternalLink, Copy, Check, Award
} from 'lucide-react';

interface FintracAttestationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDownloadCsv: () => void;
  merkleRoot: string;
  signingAuthority: string;
  lastDigest: string | null;
  usdCadRate: number;
}

export default function FintracAttestationModal({
  isOpen,
  onClose,
  onDownloadCsv,
  merkleRoot,
  signingAuthority,
  lastDigest,
  usdCadRate
}: FintracAttestationModalProps) {
  const [copiedKey, setCopiedKey] = useState(false);
  const [isExportingJson, setIsExportingJson] = useState(false);

  if (!isOpen) return null;

  const nowIso = new Date().toISOString();
  const certDate = new Date().toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  const handleCopyAuthority = () => {
    navigator.clipboard.writeText(signingAuthority);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const handleDownloadBatchJson = () => {
    setIsExportingJson(true);
    try {
      const payload = {
        "schema": "UNIFIED7_INTERNAL_DRAFT_V1",
        "reportType": "UNIFIED7_INTERNAL_DRAFT_ONLY", 
        "documentIssuer": "UNIFIED7 application — not a reporting entity or statutory submission", 
        "evidenceClass": "UNVERIFIED_LOCAL_APPLICATION_CLAIMS", 
        "statutoryAuthority": null,
        "reportingEntity": {
          "legalName": null,
          "msbRegistrationNumber": null,
          "jurisdiction": "NOT_VERIFIED",
          "operatingAddress": null
        },
        "reportedCounterpartyClaim": "Coinbase Canada Inc. / Sovereign Treasury Services — not independently verified", 
        "submissionMetadata": {
          "generatedAt": nowIso,
          "applicationSuppliedMerkleField": merkleRoot || null,
          "externalMerkleProofVerified": false,
          "documentDigestSha256": lastDigest || null,
          "signaturePresent": false,
          "configuredAuthorityAddress": signingAuthority || null,
          "interbankExchangeRateSource": "NOT_VERIFIED", 
          "appliedUsdCadRate": usdCadRate
        },
        "largeValueSchedules": [
          {
            "schedule": "Schedule 1 - Large Value Electronic Funds Transfer (EFTR)",
            "traceId": "TRACE-CA-540-05012-REDACTED-1M",
            "lynxMessageId": "LYNX20260922MNLF0092147",
            "iso20022Standard": "pacs.002.001.10 / pacs.008.001.08",
            "clearingNetwork": "Payments Canada Lynx RTGS / CAAPC",
            "clearingRule": "Payments Canada Rule L1",
            "settlementStatus": "UNVERIFIED",
            "settlementStatusDescription": "No independent bank or Payments Canada confirmation is attached", 
            "grossSettlementAmountCad": 1403380.00,
            "instructedAmountUsd": 1000000.00,
            "evidenceClass": "HISTORICAL_APPLICATION_CLAIM_NOT_EXTERNALLY_CONFIRMED", 
            "originator": {
              "legalName": "Marcel William Joey Laframboise",
              "identifier": null,
              "institution": "Wise US Inc. — reported counterparty claim, not independently confirmed",
              "accountNumber": null,
              "associatedEvmAddressClaim": signingAuthority || null
            },
            "beneficiary": {
              "legalName": "Marcel William Joey Laframboise",
              "financialInstitutionName": "Manulife Bank of Canada",
              "institutionNumber": "0540",
              "transitNumber": "05012",
              "accountNumber": null,
              "clearingSystemId": "CAAPC",
              "evidenceClass": "HISTORICAL_APPLICATION_CLAIM_NOT_EXTERNALLY_CONFIRMED"
            }
          },
          {
            "schedule": "Schedule 2 - Large Virtual Currency Transaction (LVCTR)",
            "traceId": "LVCTR-BTC-COLD-RESERVE-2026",
            "cryptoAsset": "BTC",
            "reportedAmount": 1280.50,
            "custodyProviderClaim": "Coinbase Custody Trust Company LLC",
            "reportedVaultAddress": "bc1q8yyl8yq9np33jfxlhds6tl836rn3trl0762qsd",
            "verificationStatus": "UNVERIFIED",
            "reason": "The address checksum is valid, but no independently reproducible UTXO balance, ownership signature, or provider-issued custody statement is attached.", 
            "externalCustodyConfirmation": false,
            "onChainBalanceVerified": false
          },
          {
            "schedule": "Schedule 2 - Large Virtual Currency Transaction (LVCTR)",
            "traceId": "LVCTR-ETH-COLD-RESERVE-2026",
            "cryptoAsset": "ETH",
            "instructedAmount": 109094.28,
            "cadValuation": 421014000.00,
            "custodyProviderClaim": "Coinbase Custody Trust Company LLC — not independently confirmed",
            "associatedEvmAddressClaim": signingAuthority || null,
            "settlementLayerClaim": "Ethereum Mainnet — not independently verified",
            "status": "UNVERIFIED — no independent validator or provider confirmation attached"
          }
        ],
        "cryptographicAttestation": {
          "signatureAlgorithm": null,
          "signaturePresent": false,
          "attestationStatus": "LOCAL_DRAFT_NOT_SUBMITTED_OR_STATUTORILY_VERIFIED", 
          "antiMoneyLaunderingCompliance": "NOT_SCREENED_OR_FILED"
        }
      };

      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `UNIFIED7-Internal-Draft-${nowIso.slice(0, 10)}.json`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setIsExportingJson(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-gray-200 overflow-hidden my-8 animate-in fade-in zoom-in-95 duration-200">
        
        {/* Action Header (Hidden during browser print) */}
        <div className="print:hidden bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <span className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30">
              <Award className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-bold text-sm text-white">Local Compliance Record — Not a Filing or Certificate</h3>
              <p className="text-[11px] text-slate-400">Draft application record only • No FINTRAC or bank submission verified</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 transition-colors border border-slate-700 cursor-pointer"
              title="Print or save as PDF"
            >
              <Printer className="w-3.5 h-3.5 text-blue-400" />
              <span>Print / Save PDF</span>
            </button>
            <button
              onClick={handleDownloadBatchJson}
              disabled={isExportingJson}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 transition-colors border border-slate-700 cursor-pointer"
              title="Download structured JSON batch payload"
            >
              <FileCode className="w-3.5 h-3.5 text-amber-400" />
              <span>Batch JSON</span>
            </button>
            <button
              onClick={onDownloadCsv}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Download signed CSV audit report"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-white" />
              <span>Signed CSV</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors ml-2 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Certificate Body */}
        <div className="p-8 sm:p-12 space-y-8 bg-white text-gray-900 font-sans print:p-0 print:space-y-6">
          
          {/* Official Letterhead */}
          <div className="border-b-2 border-gray-900 pb-6 flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
            <div>
              <div className="flex items-center space-x-2">
                <div className="w-9 h-9 rounded-lg bg-[#0052FF] text-white flex items-center justify-center font-black text-xl">
                  C
                </div>
                <div>
                  <h1 className="text-xl font-black uppercase tracking-tight text-gray-900">UNIFIED7 — INTERNAL AUDIT DRAFT</h1>
                  <p className="text-[11px] font-bold text-gray-500 tracking-wider">INTERNAL RECORD REVIEW — NOT A THIRD-PARTY ATTESTATION</p>
                </div>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                Bay Adelaide Centre, East Tower &bull; 22 Adelaide St W, Toronto, ON M5H 4E3<br />
                FINTRAC filing / MSB registration: <strong>Not supplied or independently verified</strong>
              </p>
            </div>

            <div className="text-right sm:text-right font-mono text-xs text-gray-600">
              <div className="inline-block bg-emerald-50 border border-emerald-300 px-3 py-1 rounded-lg text-emerald-800 font-bold mb-1">
                DRAFT ONLY — NOT SUBMITTED OR VERIFIED
              </div>
              <div>Date: <strong>{certDate}</strong></div>
              <div>Doc Ref: <span className="font-bold">UNIFIED7-LOCAL-DRAFT-2026</span></div>
            </div>
          </div>

          {/* Certificate Title */}
          <div className="text-center space-y-1.5 py-2">
            <h2 className="text-2xl font-black text-gray-900 tracking-tight">
              INTERNAL SUMMARY OF REPORTED FINANCIAL ACTIVITY
            </h2>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest">
              Pursuant to the Proceeds of Crime (Money Laundering) and Terrorist Financing Act (PCMLTFA)
            </p>
          </div>

          {/* Core Attestation Statement */}
          <div className="bg-gray-50 rounded-2xl p-6 border border-gray-200 text-xs leading-relaxed text-gray-700 space-y-3">
            <p>
              This internal draft summarizes claims and records entered into the UNIFIED7 application. It is not issued by Coinbase, FINTRAC, the Bank of Canada, Payments Canada, or a bank. It does not certify that any transaction was processed, settled, filed, or accepted by a regulator or clearing system.
            </p>
            <p>
              No independently verified proof-of-reserves, custody statement, regulator filing, or externally published Merkle solvency root is established by this document. Treat all reported balances and transaction references as unverified until corroborated by the relevant institution and public ledger.
            </p>
          </div>

          {/* Large-Value Transaction Details Schedule */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b border-gray-200 pb-1 flex items-center justify-between">
              <span>Schedule 1: Large Value Electronic Funds Transfer (EFTR) Details</span>
              <span className="text-amber-700 font-mono font-bold">Reported rail claim — not confirmed</span>
            </h3>

            <div className="border border-gray-200 rounded-xl overflow-hidden text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 bg-gray-100 p-3 font-bold text-gray-600 border-b border-gray-200">
                <div>Trace & Lynx Identifier</div>
                <div>Principal Beneficiary</div>
                <div>Routing & Account</div>
                <div className="text-right">Reported Amount (CAD)</div>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-4 gap-4 font-mono items-center bg-white">
                <div>
                  <div className="font-bold text-gray-900">TRACE-CA-540-05012-1815740-1M</div>
                  <div className="text-[10px] text-gray-500">Lynx: LYNX20260922MNLF0092147</div>
                  <div className="text-[10px] text-amber-700 font-bold">Status: UNVERIFIED — external confirmation not attached</div>
                </div>
                <div>
                  <div className="font-bold text-gray-900 font-sans">Marcel William Joey Laframboise</div>
                  <div className="text-[10px] text-gray-500">Manulife Bank of Canada (0540)</div>
                </div>
                <div>
                  <div className="text-gray-900">Transit: <strong>05012</strong></div>
                  <div className="text-gray-900">Account: <strong>Not included in this draft</strong></div>
                  <div className="text-[10px] text-gray-500">Rule L1 Priority Queue</div>
                </div>
                <div className="text-right">
                  <div className="text-base font-black text-amber-700">Reported: $1,403,380.00 CAD</div>
                  <div className="text-[10px] text-gray-500">($1,000,000.00 USD @ 1.403380)</div>
                </div>
              </div>
            </div>
          </div>

          {/* Historical Virtual Currency Claims — Not Attested */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b border-gray-200 pb-1">
              Schedule 2: Reported Virtual Currency Holdings & Address References
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono">
              <div className="border border-gray-200 rounded-xl p-4 bg-gray-50/50 space-y-1">
                <div className="flex justify-between items-center font-bold text-gray-900">
                  <span>Bitcoin Segregated Vault</span>
                  <span className="text-amber-700">UNVERIFIED — NOT ATTESTED</span>
                </div>
                <div className="text-[11px] text-gray-500 font-sans">
                  Historical application claim: 1,280.50 BTC • No independent Coinbase custody confirmation.
                </div>
                <div className="text-[10px] text-gray-400 break-all select-all pt-1">
                  The U6 cold-reserve address fails Bech32 validation. U7 separately associates this claim with the checksum-valid named U6 personal address; neither mapping has independently verified balance, ownership, or custody evidence.
                </div>
              </div>

              <div className="border border-gray-200 rounded-xl p-4 bg-gray-50/50 space-y-1">
                <div className="flex justify-between items-center font-bold text-gray-900">
                  <span>Ethereum L1 Beacon Vault</span>
                  <span className="text-amber-700">UNVERIFIED — 109,094.28 ETH CLAIM</span>
                </div>
                <div className="text-[11px] text-gray-500 font-sans">
                  Historical application valuation claim: $421,014,000.00 CAD • No independent custody or Beacon Chain proof attached
                </div>
                <div className="text-[10px] text-gray-400 break-all select-all pt-1">
                  Authority: 0x742d35Cc6634C0532925a3b844Bc454e4438f44e
                </div>
              </div>
            </div>
          </div>

          {/* Cryptographic Verification Seal & Hashes */}
          <div className="border-t-2 border-gray-900 pt-6 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block">
                  APPLICATION-SUPPLIED HASH FIELD — NOT EXTERNAL PROOF
                </span>
                <span className="font-mono text-xs font-bold text-blue-700 break-all select-all">
                  {merkleRoot}
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono text-xs bg-gray-100 px-3 py-1.5 rounded-lg border border-gray-200 shrink-0">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                <span className="font-bold text-gray-800">SIGNATURE NOT VERIFIED</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono pt-2">
              <div>
                <span className="text-gray-400 text-[10px] uppercase font-bold block">Document Digest (SHA-256):</span>
                <span className="text-gray-800 break-all select-all">
                  {lastDigest || 'Not generated'}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-400 text-[10px] uppercase font-bold">Configured authority address (not signature proof):</span>
                  <button
                    onClick={handleCopyAuthority}
                    className="text-[10px] text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey ? 'Copied' : 'Copy Key'}</span>
                  </button>
                </div>
                <span className="text-gray-800 break-all select-all">
                  {signingAuthority}
                </span>
              </div>
            </div>

            {/* Signature Blocks */}
            <div className="pt-8 grid grid-cols-1 sm:grid-cols-2 gap-8 font-sans">
              <div className="border-t border-gray-400 pt-3">
                <p className="font-bold text-sm text-gray-900">Chief Compliance Officer</p>
                <p className="text-xs text-gray-500">UNIFIED7 internal draft • Not a regulatory filing or third-party attestation</p>
                <p className="text-[10px] font-mono text-gray-400 mt-1">Status: Not attested</p>
              </div>

              <div className="border-t border-gray-400 pt-3">
                <p className="font-bold text-sm text-gray-900">Independent auditor</p>
                <p className="text-xs text-gray-500">Not supplied or independently confirmed</p>
                <p className="text-[10px] font-mono text-gray-400 mt-1">No audit opinion attached</p>
              </div>
            </div>
          </div>

        </div>

        {/* Modal Footer (Hidden during browser print) */}
        <div className="print:hidden bg-gray-50 px-6 py-4 border-t border-gray-200 flex flex-col sm:flex-row justify-between items-center gap-3">
          <span className="text-xs text-gray-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Internal draft only — no FINTRAC filing or compliance determination is established.</span>
          </span>

          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4 text-white" />
              <span>Print Draft Summary</span>
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold text-xs transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
