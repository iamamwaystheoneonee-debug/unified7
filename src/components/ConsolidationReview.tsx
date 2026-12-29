import React, { useRef, useState } from 'react';
import { ethers } from 'ethers';
import ConsolidationReceiver from './ConsolidationReceiver';
import { listVaultMetadata } from '../lib/vault-storage';
import { planConsolidation, type ConsolidationPlan } from '../lib/consolidation-plan';

export default function ConsolidationReview({ refresh, verified }: { refresh: () => Promise<void>; verified: string[] }) {
  const [destination, setDestination] = useState('');
  const [plans, setPlans] = useState<ConsolidationPlan[]>([]);
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  async function scan() {
    const request = ++generation.current;
    setBusy(true);
    setPlans([]);
    setIssues([]);
    const found: ConsolidationPlan[] = [];
    const notes: string[] = [];
    try {
      const injected = (window as Window & {ethereum?: ethers.Eip1193Provider}).ethereum;
      if (!injected) throw new Error('NO_PROVIDER');
      const provider = new ethers.BrowserProvider(injected);
      const network = await provider.getNetwork();
      const sources = new Set<string>(verified.map(address => ethers.getAddress(address)));
      for (const record of await listVaultMetadata()) {
        if (record.address && ethers.isAddress(record.address)) sources.add(ethers.getAddress(record.address));
      }
      sources.delete(destination);
      if (!sources.size) notes.push('No other Ethereum addresses were found in this browser vault.');
      for (const source of sources) {
        if (request !== generation.current) return;
        try {
          const plan = await planConsolidation(provider, source, destination);
          if (plan.chainId !== network.chainId) throw new Error('NETWORK_CHANGED');
          found.push(plan);
        } catch {
          notes.push(source + ' — balance or fee quote unavailable. Excluded.');
        }
      }
      if (request !== generation.current) return;
      if ((await provider.getNetwork()).chainId !== network.chainId) throw new Error('NETWORK_CHANGED');
      setPlans(found);
      setIssues(notes);
    } catch {
      if (request === generation.current) setIssues(['Cannot verify network or inventory. Check the connected browser provider and try again.']);
    } finally {
      if (request === generation.current) setBusy(false);
    }
  }
  return <details className="rounded-xl border border-slate-600 p-4">
    <summary className="cursor-pointer font-semibold">ETH and native USDC consolidation</summary>
    <p className="my-3">Local vault review only. This view cannot register, approve or send a transfer. Circle and external accounts require separate provider evidence.</p>
    <ConsolidationReceiver onVerified={address => {
      generation.current++;
      setDestination(ethers.getAddress(address));
      setPlans([]); setIssues([]); setBusy(false);
      void refresh();
    }}/>
    {destination && <div className="mt-4 break-all">
      <p>Verified local destination {destination}</p>
      <button type="button" disabled={busy} className="my-3 rounded bg-indigo-700 p-2 text-white" onClick={scan}>
        {busy ? 'Reading balances…' : 'Check local addresses on the selected network'}
      </button>
      <p>Each scan shares public addresses with the selected RPC provider. Estimates are snapshots. Address proof is separate from delegation and transfer approval.</p>
      {issues.map(note => <p className="text-amber-300" key={note}>{note}</p>)}
      {plans.map(plan => <article key={plan.source} className="my-3 border-t border-slate-600 pt-3">
        <p>{verified.includes(plan.source) ? "Existing signature matches this source" : "No matching proof in this session"}</p>
        <p>{plan.source} · Chain {String(plan.chainId)} · Block {plan.block}</p>
        <p>{ethers.formatEther(plan.ethBalance)} ETH · {ethers.formatUnits(plan.usdcBalance,6)} native USDC</p>
        <p>Token {plan.usdcContract}</p>
        {plan.warnings.map(w => <p key={w}>{w}</p>)}
        {plan.steps.map(step => <p key={step.asset}>Estimate {ethers.formatUnits(step.amount,step.asset === 'ETH' ? 18 : 6)} {step.asset} · Fee ceiling {ethers.formatEther(step.maxFee)} ETH</p>)}
      </article>)}
    </div>}
  </details>;
}
