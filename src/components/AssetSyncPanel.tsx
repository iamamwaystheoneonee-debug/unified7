import React, { useState } from 'react';

type ScanStatus = 'IDLE' | 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'DEAD' | 'PROCESSOR_FAILED';

interface JobResponse {
  success?: boolean;
  status?: ScanStatus | string;
  jobId?: string;
  error?: string;
  message?: string;
  chains?: Array<{ chainId: number; chainName: string; status: string; observations?: unknown[] }>;
  persistence?: { status?: string; inserted?: number; duplicates?: number; attempted?: number };
  attempts?: number;
  maxAttempts?: number;
}

const API_ROOT = '/api/sovereign/blockchain/watch-scan/jobs';

function sessionToken(): string {
  return sessionStorage.getItem('cb_auth_jwt_token') ||
    localStorage.getItem('cb_auth_jwt_token') || '';
}

async function apiRequest(path: string, init: RequestInit = {}): Promise<JobResponse> {
  const token = sessionToken();
  if (!token) throw new Error('Your authenticated session is unavailable. Sign in again before scanning.');
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {})
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || payload.message || `Asset scan request failed (${response.status})`);
  return payload;
}

export default function AssetSyncPanel() {
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState('');
  const [status, setStatus] = useState<ScanStatus>('IDLE');
  const [details, setDetails] = useState('');
  const [chains, setChains] = useState<JobResponse['chains']>([]);

  const refreshStatus = async (id = jobId) => {
    if (!id) return;
    const result = await apiRequest(`${API_ROOT}/${encodeURIComponent(id)}`);
    setStatus((result.status as ScanStatus) || 'IDLE');
    setDetails(`Job ${id}: ${result.status || 'UNKNOWN'} · attempts ${result.attempts ?? 0}/${result.maxAttempts ?? 0}`);
  };

  const startScan = async () => {
    setBusy(true);
    setDetails('');
    setChains([]);
    try {
      const idempotencyKey = globalThis.crypto?.randomUUID?.() ||
        `asset-scan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const queued = await apiRequest(API_ROOT, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ chains: [1, 10, 42161, 8453] })
      });
      if (!queued.jobId) throw new Error('The server did not return an asset scan job ID.');
      setJobId(queued.jobId);
      setStatus((queued.status as ScanStatus) || 'PENDING');
      setDetails(`Queued job ${queued.jobId}; starting a user-scoped scan.`);

      const processed = await apiRequest(`${API_ROOT}/process-next`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      if (Array.isArray(processed.chains)) setChains(processed.chains);
      await refreshStatus(queued.jobId);
      setDetails((current) => `${current} · Processor: ${processed.status || 'UNKNOWN'}`);
    } catch (error: any) {
      setStatus('FAILED');
      setDetails(error?.message || 'Asset scan could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    setBusy(true);
    try { await refreshStatus(); }
    catch (error: any) { setDetails(error?.message || 'Unable to refresh job status.'); }
    finally { setBusy(false); }
  };

  return (
    <section className="border border-slate-700 bg-slate-950/70 rounded-2xl p-4 sm:p-5 space-y-3" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Multi-network asset sync</h3>
          <p className="text-xs text-slate-400 mt-1">Read-only RPC scans · Ethereum · Optimism · Arbitrum · Base</p>
        </div>
        <span className="text-xs rounded-full border border-slate-700 px-2.5 py-1 text-slate-300">{status}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={startScan} disabled={busy}
          className="rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white">
          {busy ? 'Scanning…' : 'Scan wallet assets'}
        </button>
        <button type="button" onClick={refresh} disabled={busy || !jobId}
          className="rounded-lg border border-slate-600 hover:bg-slate-800 disabled:opacity-50 px-4 py-2 text-sm text-slate-200">
          Refresh status
        </button>
      </div>
      {jobId && <p className="text-xs text-slate-400 break-all">Job ID: {jobId}</p>}
      {details && <p className="text-xs text-slate-300">{details}</p>}
      {chains && chains.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {chains.map((chain) => (
            <div key={chain.chainId} className="rounded-lg bg-slate-900 border border-slate-800 px-3 py-2">
              <div className="flex justify-between gap-2 text-xs">
                <span className="text-slate-200">{chain.chainName}</span>
                <span className="text-slate-400">{chain.status}</span>
              </div>
              <p className="text-xs text-slate-500 mt-1">{chain.observations?.length || 0} balance observations</p>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-slate-500">This reads public-chain balances and stores observations separately. It does not sign transactions or change wallet or ledger balances.</p>
    </section>
  );
}
