import React, { useMemo } from 'react';
import { jsPDF } from 'jspdf';
import { FileText, ShieldAlert, Eye, Wallet, Landmark, Database, Coins } from 'lucide-react';
import { buildVerifiedPortfolioView } from '../lib/verified-portfolio-view';

interface SovereignIntelligenceViewProps {
  user: any;
  sovIntelState: any;
  onSaveIntel: (newIntel: any) => Promise<void>;
  sovereignTokens: any[];
  unifiedAssetSnapshot?: any;
  usdRates: Record<string, number>;
  requestSovereignAuthorization: (title: string, description: string, callback: () => void) => Promise<void>;
  triggerNotification: (msg: string, type: 'success' | 'error' | 'info') => void;
  saveAuditLog: (uid: string, action: string, details: string) => Promise<void>;
  activeReconTab?: 'unified' | 'exchanges' | 'yield' | 'wise' | 'gold' | 'delegation' | 'osc-insurance' | 'kyc-passport';
  setActiveReconTab?: (tab: 'unified' | 'exchanges' | 'yield' | 'wise' | 'gold' | 'delegation' | 'osc-insurance' | 'kyc-passport') => void;
  onUpdateTokens?: (newTokens: any[]) => Promise<void>;
  wallets?: any[];
  marshallConfig?: any;
  onCreateYieldWallet?: (name: string, chain: any) => Promise<string | null>;
  onAddTransaction?: (tx: any) => void;
}

const tabs = [
  ['unified', 'Asset inventory'],
  ['exchanges', 'Providers'],
  ['yield', 'Yield'],
  ['wise', 'Wise'],
  ['gold', 'Gold'],
  ['delegation', 'Delegation'],
  ['osc-insurance', 'Regulation & insurance'],
  ['kyc-passport', 'Identity']
] as const;

const money = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(Number(value))
    ? 'Unavailable'
    : `US$${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function SovereignIntelligenceView({
  user,
  sovIntelState,
  sovereignTokens,
  unifiedAssetSnapshot,
  triggerNotification,
  activeReconTab = 'unified',
  setActiveReconTab = () => {},
  marshallConfig
}: SovereignIntelligenceViewProps) {
  const portfolio = useMemo(
    () => buildVerifiedPortfolioView(unifiedAssetSnapshot),
    [unifiedAssetSnapshot]
  );

  const eligibleIds = useMemo(
    () => new Set(portfolio.eligibleOnChainObservations.map((item: any) => String(item.id))),
    [portfolio]
  );

  const rows = useMemo(() => portfolio.onChainObservations.map((item: any) => {
    const amount = Number(item.amount);
    const price = Number(item.priceUsd);
    const eligible = eligibleIds.has(String(item.id));
    const hasPrice = eligible && Number.isFinite(price) && price > 0;
    return {
      id: String(item.id),
      symbol: String(item.symbol || 'UNKNOWN').toUpperCase(),
      network: String(item.network || 'Unknown network'),
      amount: Number.isFinite(amount) ? amount : 0,
      valueUsd: hasPrice ? amount * price : null,
      evidence: eligible ? 'Authenticated wallet record' : 'Watch-only / ownership not verified',
      address: String(item.address || '')
    };
  }), [portfolio, eligibleIds]);

  const providerRows = portfolio.providerBalances.map((item: any) => ({
    id: String(item.id),
    provider: String(item.network || 'Provider'),
    symbol: String(item.symbol || 'Unknown').toUpperCase(),
    amount: Number(item.amount),
    valueUsd: Number(item.priceUsd) > 0 ? Number(item.amount) * Number(item.priceUsd) : null,
    observedAt: String(item.observedAt || '')
  }));

  const verifiedGold = portfolio.eligibleOnChainObservations
    .filter((item: any) => ['XAUT', 'PAXG', 'GOLD'].includes(String(item.symbol || '').toUpperCase()))
    .reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0);

  const generateSnapshotReport = () => {
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const observations = rows.slice(0, 32);
      let y = 18;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(17);
      doc.text('UNIFIED7 Portfolio Snapshot', 14, y);
      y += 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text('READ-ONLY REPORT — NOT AN AUDIT OR CUSTODY CERTIFICATE', 14, y);
      y += 8;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Generated: ${new Date().toISOString()}`, 14, y); y += 6;
      doc.text(`Snapshot status: ${portfolio.status}`, 14, y); y += 6;
      doc.text(`On-chain valuation: ${money(portfolio.onChainTotalUsd)}`, 14, y); y += 6;
      doc.text(`Authenticated provider balances: ${money(providerRows.length > 0 ? portfolio.providerTotalUsd : null)}`, 14, y); y += 8;
      const disclaimer = 'This report does not prove ownership, signing authority, custody, insurance, regulatory status, liquidity, or spendability. Watch-only addresses and internal ledger records are excluded from verified totals.';
      const disclaimerLines = doc.splitTextToSize(disclaimer, 180);
      doc.text(disclaimerLines, 14, y); y += disclaimerLines.length * 4.5 + 6;
      doc.setFont('helvetica', 'bold');
      doc.text('On-chain observations', 14, y); y += 7;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      for (const item of observations) {
        const line = `${item.symbol} | ${item.amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} | ${item.network} | ${item.evidence} | ${money(item.valueUsd)}`;
        const wrapped = doc.splitTextToSize(line, 180);
        if (y + wrapped.length * 4.2 > 280) { doc.addPage(); y = 18; }
        doc.text(wrapped, 14, y); y += wrapped.length * 4.2 + 2;
      }
      doc.save('unified7-portfolio-snapshot.pdf');
      triggerNotification('Read-only portfolio snapshot report generated. It is not a custody or audit certificate.', 'info');
    } catch (error: any) {
      triggerNotification(error?.message || 'Could not generate the portfolio snapshot report.', 'error');
    }
  };

  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 sm:p-5 space-y-3">
      <h3 className="text-sm font-bold text-white">{title}</h3>
      {children}
    </section>
  );

  const Notice = ({ children }: { children: React.ReactNode }) => (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
      {children}
    </div>
  );

  return (
    <div className="space-y-5 text-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-amber-400" />
            <h2 className="text-xl font-black text-white">Sovereign Intelligence</h2>
            <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-1 text-[9px] font-bold uppercase text-slate-300">Read only</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">Evidence-scoped wallet observations and saved account records.</p>
        </div>
        <button onClick={generateSnapshotReport} className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20">
          <FileText className="h-4 w-4" /> Export snapshot report
        </button>
      </div>

      <Notice>
        This workspace does not certify custody, regulatory registration, insurance coverage, ownership, or spendability. No transfers, trades, yield claims, or bank settlements are executed from this screen.
      </Notice>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-slate-400"><Database className="h-4 w-4" /> Snapshot status</div>
          <div className="mt-2 text-lg font-black text-white">{portfolio.status}</div>
          <div className="mt-1 text-[10px] text-slate-500">{unifiedAssetSnapshot?.generatedAt ? new Date(unifiedAssetSnapshot.generatedAt).toLocaleString() : 'No snapshot timestamp'}</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-slate-400"><Coins className="h-4 w-4" /> Complete on-chain valuation</div>
          <div className="mt-2 text-lg font-black text-white">{money(portfolio.onChainTotalUsd)}</div>
          <div className="mt-1 text-[10px] text-slate-500">Only fresh, eligible, priced observations</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-slate-400"><Landmark className="h-4 w-4" /> Provider balances</div>
          <div className="mt-2 text-lg font-black text-white">{money(portfolio.providerTotalUsd)}</div>
          <div className="mt-1 text-[10px] text-slate-500">{providerRows.length} authenticated provider observations</div>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map(([id, label]) => (
          <button key={id} onClick={() => setActiveReconTab(id)} className={`shrink-0 rounded-xl border px-3 py-2 text-[11px] font-bold ${activeReconTab === id ? 'border-amber-500/50 bg-amber-500/10 text-amber-200' : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'}`}>
            {label}
          </button>
        ))}
      </div>

      {activeReconTab === 'unified' && (
        <Section title="On-chain asset observations">
          {rows.length === 0 ? <p className="text-xs text-slate-400">No on-chain observations are available in the current snapshot.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="text-[10px] uppercase text-slate-500">
                  <tr><th className="py-2">Asset</th><th>Network</th><th>Observed amount</th><th>Evidence</th><th className="text-right">USD value</th></tr>
                </thead>
                <tbody>
                  {rows.map((item) => (
                    <tr key={item.id} className="border-t border-slate-800">
                      <td className="py-2 font-bold text-white">{item.symbol}</td>
                      <td className="text-slate-400">{item.network}</td>
                      <td className="font-mono text-slate-300">{item.amount.toLocaleString(undefined, { maximumFractionDigits: 8 })}</td>
                      <td className={item.evidence.startsWith('Authenticated') ? 'text-emerald-300' : 'text-amber-300'}>{item.evidence}</td>
                      <td className="text-right font-mono">{money(item.valueUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Notice>Watch-only observations can show balances at a public address, but they are not counted as assets under the account until ownership/control is independently established.</Notice>
        </Section>
      )}

      {activeReconTab === 'exchanges' && (
        <Section title="Exchange and provider connections">
          {providerRows.length === 0 ? <p className="text-xs text-slate-400">No authenticated live provider balance response is available.</p> : providerRows.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 border-b border-slate-800 py-2 last:border-0 text-xs">
              <div><div className="font-bold text-white">{item.provider} · {item.symbol}</div><div className="text-[10px] text-slate-500">{item.observedAt}</div></div>
              <div className="text-right font-mono text-slate-200">{item.amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} {item.symbol}<div className="text-[10px] text-slate-500">{money(item.valueUsd)}</div></div>
            </div>
          ))}
          <Notice>Configured credentials alone do not prove an exchange account is connected. Only authenticated provider API responses are shown here.</Notice>
        </Section>
      )}

      {activeReconTab === 'yield' && (
        <Section title="Yield and staking">
          <div className="flex items-center gap-2 text-sm font-bold text-white"><ShieldAlert className="h-4 w-4 text-amber-400" /> No verified claimable yield source</div>
          <p className="text-xs text-slate-400">No live staking or yield provider response currently supplies a claimable amount. Simulated APY, estimated rewards, and locally saved allocations are not treated as claimable funds.</p>
          <Notice>No yield claim or sweep is available from this screen. A provider adapter, destination verification, and on-chain transaction receipt are required.</Notice>
          <div className="text-xs text-slate-500">Saved staking record: {Number(sovIntelState?.stakedEth || 0).toLocaleString(undefined, { maximumFractionDigits: 8 })} ETH · not independently verified.</div>
        </Section>
      )}

      {activeReconTab === 'wise' && (
        <Section title="Wise provider observations">
          {providerRows.filter((item) => /wise/i.test(item.provider)).length === 0
            ? <p className="text-xs text-slate-400">No live authenticated Wise balance observation is available.</p>
            : providerRows.filter((item) => /wise/i.test(item.provider)).map((item) => (
              <div key={item.id} className="flex justify-between border-b border-slate-800 py-2 text-xs"><span>{item.symbol}</span><span className="font-mono">{item.amount.toLocaleString()} · {money(item.valueUsd)}</span></div>
            ))}
          <Notice>Wise account ownership, recipient details, and payout settlement must be verified independently. This panel does not initiate transfers.</Notice>
        </Section>
      )}

      {activeReconTab === 'gold' && (
        <Section title="Tokenized gold observations">
          <div className="text-2xl font-black text-white">{verifiedGold.toLocaleString(undefined, { maximumFractionDigits: 8 })} <span className="text-xs text-slate-400">verified token units</span></div>
          <p className="text-xs text-slate-400">Only eligible XAUT/PAXG/GOLD token observations are counted. Token balances do not prove physical bullion allocation, serial numbers, vault custody, or insurance.</p>
          <Notice>No Swiss vault, bullion custodian, or physical-reserve attestation is connected.</Notice>
        </Section>
      )}

      {activeReconTab === 'delegation' && (
        <Section title="Delegation and multisignature">
          <div className="text-xs text-slate-300">Saved multisignature field: <strong>{String(sovIntelState?.multiSigStatus || 'UNVERIFIED')}</strong> · not independently verified.</div>
          <div className="text-xs text-slate-300">Configured address: <strong className="break-all">{marshallConfig?.address || 'Not configured'}</strong></div>
          <Notice>Address derivation or a local status field does not prove signing authority. No delegation or signing transaction is performed here.</Notice>
        </Section>
      )}

      {activeReconTab === 'osc-insurance' && (
        <Section title="Regulatory and insurance status">
          <div className="flex items-center gap-2 text-sm font-bold text-white"><ShieldAlert className="h-4 w-4 text-amber-400" /> Not verified</div>
          <p className="text-xs text-slate-400">No OSC registration, CIRO/CIPF membership, CDIC coverage, Lloyd's insurance, Swiss custody, or HSM attestation has been verified for this application.</p>
          <Notice>Do not rely on this application as a regulated investment dealer, insured deposit account, or insured custody provider unless independently confirmed by the relevant institution or regulator.</Notice>
        </Section>
      )}

      {activeReconTab === 'kyc-passport' && (
        <Section title="Identity and KYC">
          <div className="text-xs text-slate-300">Profile KYC level: <strong>{String(user?.kycLevel ?? 'Unknown')}</strong></div>
          <div className="text-xs text-slate-300">Identity verification status: <strong>Not independently verified in this panel</strong></div>
          <Notice>Local profile fields and saved KYC levels are not proof of a completed third-party identity check.</Notice>
        </Section>
      )}

      <div className="flex items-center gap-2 text-[10px] text-slate-500">
        <Wallet className="h-3.5 w-3.5" />
        Saved local token records: {Array.isArray(sovereignTokens) ? sovereignTokens.length : 0} · excluded from verified totals.
      </div>
    </div>
  );
}
