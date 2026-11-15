import React, { useCallback, useEffect, useState } from 'react';
import { DealConfig } from '../types';
import { CheckCircle2, KeyRound, LoaderCircle, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';

interface SecretsManagerViewProps {
  config: DealConfig;
  onCopy: (text: string, title: string) => void;
  onShowToast: (type: 'success' | 'info' | 'error', title: string, message?: string) => void;
  onNavigateToTab?: (tab: any) => void;
}

type SecretInventoryItem = {
  name: string;
  source: 'gcp_secret_manager' | 'environment' | 'unavailable';
  lastRefreshedAt: string | null;
  isConfigured: boolean;
};

export const SecretsManagerView: React.FC<SecretsManagerViewProps> = ({ config }) => {
  const [secrets, setSecrets] = useState<SecretInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const loadInventory = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/secrets/inventory', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
        signal
      });
      if (!response.ok) {
        throw new Error(response.status === 401 || response.status === 403
          ? 'Sign in with an authorized account to view secret metadata.'
          : 'The server could not provide Secrets Manager inventory.');
      }

      const result = await response.json();
      if (!Array.isArray(result?.secrets)) {
        throw new Error('The server returned an invalid secret inventory response.');
      }

      setSecrets(result.secrets);
      setLastCheckedAt(String(result.timestamp || new Date().toISOString()));
    } catch (loadError) {
      if (signal?.aborted) return;
      setSecrets([]);
      setError(loadError instanceof Error ? loadError.message : 'Secrets Manager inventory is unavailable.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadInventory(controller.signal);
    return () => controller.abort();
  }, [loadInventory]);

  const configuredCount = secrets.filter((secret) => secret.isConfigured).length;
  const gcpCount = secrets.filter((secret) => secret.source === 'gcp_secret_manager').length;

  return (
    <section className="space-y-6 animate-in fade-in duration-200">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-violet-700">
            Deployment-managed credentials
          </span>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900">
            Secrets Manager
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Read-only configuration inventory for {config.projectName}. Secret values are never sent to this page.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadInventory()}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh inventory
        </button>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <KeyRound className="h-4 w-4 text-violet-600" />
            Known identifiers
          </div>
          <div className="mt-1 text-2xl font-black text-slate-900">{loading ? '—' : secrets.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Configured
          </div>
          <div className="mt-1 text-2xl font-black text-slate-900">{loading ? '—' : configuredCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <ShieldAlert className="h-4 w-4 text-blue-600" />
            Loaded from Google Secret Manager
          </div>
          <div className="mt-1 text-2xl font-black text-slate-900">{loading ? '—' : gcpCount}</div>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-1 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-bold text-slate-900">Credential identifiers</h2>
          <span className="text-xs text-slate-500">
            {lastCheckedAt ? `Checked ${new Date(lastCheckedAt).toLocaleString()}` : 'No successful inventory check'}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Loading metadata…
          </div>
        ) : secrets.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">
            No inventory metadata is available. This does not indicate that credentials are present or operational.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {secrets.map((secret) => (
              <li key={secret.name} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <code className="text-xs font-semibold text-slate-800">{secret.name}</code>
                <div className="flex items-center gap-3 text-xs">
                  <span className={secret.isConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                    {secret.isConfigured ? 'Configured' : 'Unavailable'}
                  </span>
                  <span className="text-slate-500">{secret.source.replaceAll('_', ' ')}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-slate-500">
        This inventory verifies configuration presence only. It does not prove provider authentication, transaction execution, settlement, or reconciliation.
      </p>
    </section>
  );
};
