import React, { useEffect, useState } from 'react';
import { DealConfig, SovereignSecret, SecretCategory } from '../types';
import { 
  KeyRound, 
  Lock, 
  Unlock, 
  ShieldCheck, 
  Copy, 
  Check, 
  Plus, 
  Search, 
  Filter, 
  RefreshCw, 
  Download, 
  Upload, 
  Trash2, 
  Eye, 
  EyeOff, 
  Sparkles, 
  AlertTriangle, 
  Server, 
  FileCode2, 
  CheckCircle2, 
  Clock, 
  X,
  Layers,
  ArrowRight
} from 'lucide-react';

interface SecretsManagerViewProps {
  config: DealConfig;
  onCopy: (text: string, title: string) => void;
  onShowToast: (type: 'success' | 'info' | 'error', title: string, message?: string) => void;
  onNavigateToTab?: (tab: any) => void;
}

type SecretInventoryRecord = { name: string; source: string; isConfigured: boolean; lastRefreshedAt: string };

export const SecretsManagerView: React.FC<SecretsManagerViewProps> = ({
  config,
  onCopy,
  onShowToast,
  onNavigateToTab,
}) => {
  // Read-only metadata from the authenticated server-side Secrets Manager.
  // Secret values are never requested or stored in browser state.
  const [inventory, setInventory] = useState<SecretInventoryRecord[]>([]);
  const [inventoryState, setInventoryState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/secrets/inventory', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('SECRETS_INVENTORY_UNAVAILABLE');
        const payload = await response.json();
        if (!payload?.success || !Array.isArray(payload.inventory)) throw new Error('INVALID_SECRETS_INVENTORY');
        setInventory(payload.inventory);
        setInventoryState('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setInventoryState('error');
      });
    return () => controller.abort();
  }, []);

  const getCategory = (name: string): SecretCategory => {
    if (/WALLET|HSM|SIGNER|ENCRYPTION|PIN|XPRV|JWT|HMAC/.test(name)) return 'HSM & Cryptographic Enclave';
    if (/WISE|STRIPE|COINBASE|KRAKEN|PLAID|FEDNOW|LYNX|INTERAC/.test(name)) return 'Banking & RTGS Rails';
    if (/MAIL|SMTP|TWILIO|SERVERLESS/.test(name)) return 'Serverless Email & Dispatch';
    if (/FINTRAC|DEALROOM/.test(name)) return 'Legal, Identity & Compliance';
    return 'Cloud & Infrastructure';
  };

  const secrets: SovereignSecret[] = inventory.map((item) => ({
    id: item.name,
    name: item.name.replace(/_/g, ' '),
    category: getCategory(item.name),
    value: item.isConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED',
    description: 'Server-side configuration metadata only. Secret values are never sent to the browser.',
    envVariable: item.name,
    environment: 'Production',
    lastRotated: item.lastRefreshedAt ? new Date(item.lastRefreshedAt).toLocaleString() : 'Not reported',
    rotationIntervalDays: 90,
    sensitivity: /PRIVATE_KEY|ENCRYPTION_KEY|HSM|PIN|XPRV|JWT_SECRET|HMAC/.test(item.name) ? 'Critical' : 'High'
  }));

  // UI state
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [revealedSecretIds, setRevealedSecretIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  
  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');

  // Add new secret form state
  const [newSecretName, setNewSecretName] = useState('');
  const [newSecretCategory, setNewSecretCategory] = useState<SecretCategory>('Banking & RTGS Rails');
  const [newSecretValue, setNewSecretValue] = useState('');
  const [newSecretDesc, setNewSecretDesc] = useState('');
  const [newSecretEnv, setNewSecretEnv] = useState('PROD_API_KEY');
  const [newSecretEnvironment, setNewSecretEnvironment] = useState<'Production' | 'Staging' | 'HSM Enclave'>('Production');
  const [newSecretRotationDays, setNewSecretRotationDays] = useState(90);
  const [newSecretSensitivity, setNewSecretSensitivity] = useState<'Critical' | 'High' | 'Medium'>('High');

  // Categories list
  const categories: string[] = [
    'All',
    'Banking & RTGS Rails',
    'HSM & Cryptographic Enclave',
    'Serverless Email & Dispatch',
    'Cloud & Infrastructure',
    'Legal, Identity & Compliance',
  ];

  // Toggle reveal with automatic 15-second mask timeout
  const toggleReveal = (id: string) => {
    setRevealedSecretIds(prev => {
      const nextState = !prev[id];
      if (nextState) {
        // Automatically hide after 15 seconds
        setTimeout(() => {
          setRevealedSecretIds(curr => ({ ...curr, [id]: false }));
        }, 15000);
      }
      return { ...prev, [id]: nextState };
    });
  };

  const unavailable = () => onShowToast(
    'error',
    'Secure secret backend not connected',
    'This screen cannot store, reveal, copy, rotate, import, export, or delete credentials. No secret was changed.'
  );

  const handleCopySecret = (_secret: SovereignSecret) => unavailable();
  const handleRotateSecret = (_id: string) => unavailable();
  const handleDeleteSecret = (_id: string, _name: string) => unavailable();
  const handleGenerateSecretValue = (_type: 'hex' | 'token' | 'base64' | 'passphrase') => unavailable();

  const handleCreateSecret = (e: React.FormEvent) => {
    e.preventDefault();
    setNewSecretName('');
    setNewSecretValue('');
    setNewSecretDesc('');
    setIsAddModalOpen(false);
    unavailable();
  };

  const handleExportEnv = () => unavailable();
  const handleExportJson = () => unavailable();
  const handleImportJson = () => unavailable();

  // Filtered secrets
  const filteredSecrets = secrets.filter(sec => {
    const matchesCategory = selectedCategory === 'All' || sec.category === selectedCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch = 
      sec.name.toLowerCase().includes(q) ||
      sec.envVariable.toLowerCase().includes(q) ||
      sec.description.toLowerCase().includes(q) ||
      sec.category.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  // Calculate health metrics
  const criticalCount = secrets.filter(s => s.sensitivity === 'Critical').length;
  const hsmCount = secrets.filter(s => s.environment === 'HSM Enclave').length;

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      <div role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
        <strong>Server-side Secrets Manager · metadata-only access.</strong>
        <div className="mt-1">This view reads configured/missing status and source metadata. Secret values, key material, and masked prefixes are never returned to the browser.</div>
        {inventoryState === 'loading' && <div className="mt-2 text-xs text-slate-600">Loading protected inventory…</div>}
        {inventoryState === 'error' && <div className="mt-2 text-xs text-amber-800">Inventory unavailable. Sign in with an authorized administrator account and retry.</div>}
      </div>

      {/* Top Banner Ribbon */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-violet-100 text-violet-800 border border-violet-200">
              Module 10 / Security Infrastructure
            </span>
            <span className="text-xs text-slate-500">Zero-Trust Hardware &amp; API Enclave</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
            Secrets &amp; Key Enclave Manager
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Cryptographic storage, environment variable sync, and hardware partition credentials for {config.projectName}
          </p>
        </div>

        <div className="text-xs font-semibold text-slate-600 rounded-lg border border-slate-200 px-3 py-2">
          Read-only · {inventory.filter(item => item.isConfigured).length} configured / {inventory.length} known
        </div>
      </div>

      {/* Security Health & Enclave Status Card */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Known Secret Entries</span>
            <KeyRound className="w-4 h-4 text-violet-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{secrets.length}</div>
          <div className="text-[11px] text-slate-500 font-semibold mt-0.5">Server-side metadata only</div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Cryptographic Entries</span>
            <Lock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1">{hsmCount} Keys</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Configuration status only</div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Critical Sensitivity</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-rose-700 mt-1">{criticalCount} Keys</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Automated Drift Protection</div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Rotation Telemetry</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-slate-700 mt-1">Not reported</div>
          <div className="text-[11px] text-slate-500 font-semibold mt-0.5">No rotation claim made</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, env variable, or category..."
              className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-medium">
              Showing <strong>{filteredSecrets.length}</strong> of {secrets.length} secrets
            </span>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white font-semibold shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Secrets List Container */}
      <div className="space-y-3">
        {filteredSecrets.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <KeyRound className="w-10 h-10 text-slate-400 mx-auto" />
            <h3 className="text-base font-bold text-slate-900">No Secrets Match Filter</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              No secrets found matching query &ldquo;{searchQuery}&rdquo; in category &ldquo;{selectedCategory}&rdquo;.
            </p>
            <button
              onClick={() => { setSelectedCategory('All'); setSearchQuery(''); }}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          filteredSecrets.map((secret) => {
            const isRevealed = Boolean(revealedSecretIds[secret.id]);
            const isCopied = copiedId === secret.id;

            return (
              <div
                key={secret.id}
                className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-white hover:border-slate-300 shadow-sm transition-all space-y-3"
              >
                {/* Header row: Name, Category, Sensitivity */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm sm:text-base">
                      {secret.name}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">
                      {secret.envVariable}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      secret.sensitivity === 'Critical' 
                        ? 'bg-rose-100 text-rose-800 border border-rose-200' 
                        : secret.sensitivity === 'High'
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-blue-100 text-blue-800 border border-blue-200'
                    }`}>
                      {secret.sensitivity}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-violet-50 text-violet-700 border border-violet-200">
                      {secret.environment}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>Rotated {secret.lastRotated}</span>
                    </span>
                    <span className="text-slate-300">&bull;</span>
                    <span>Every {secret.rotationIntervalDays}d</span>
                  </div>
                </div>

                {/* Description */}
                <p className="text-xs text-slate-600 leading-relaxed">
                  {secret.description}
                </p>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2 text-xs">
                    <span className={`px-2.5 py-1 rounded-lg font-bold border ${secret.value === 'CONFIGURED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                      {secret.value}
                    </span>
                    <span className="text-slate-500">Source: {inventory.find(item => item.name === secret.envVariable)?.source || 'unknown'}</span>
                  </div>
                  <span className="text-[11px] text-slate-500">Value access disabled in this inventory view</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add New Secret Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-violet-100 text-violet-700">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Add New Enclave Secret</h3>
                  <p className="text-xs text-slate-500">Store credential in client-side secure enclave</p>
                </div>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSecret} className="space-y-4 text-xs sm:text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Secret Display Name</label>
                <input
                  type="text"
                  required
                  value={newSecretName}
                  onChange={(e) => setNewSecretName(e.target.value)}
                  placeholder="e.g. FedNow Production Gateway API Key"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={newSecretCategory}
                    onChange={(e) => setNewSecretCategory(e.target.value as SecretCategory)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:outline-none"
                  >
                    <option value="Banking & RTGS Rails">Banking &amp; RTGS Rails</option>
                    <option value="HSM & Cryptographic Enclave">HSM &amp; Cryptographic Enclave</option>
                    <option value="Serverless Email & Dispatch">Serverless Email &amp; Dispatch</option>
                    <option value="Cloud & Infrastructure">Cloud &amp; Infrastructure</option>
                    <option value="Legal, Identity & Compliance">Legal, Identity &amp; Compliance</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Environment Variable</label>
                  <input
                    type="text"
                    required
                    value={newSecretEnv}
                    onChange={(e) => setNewSecretEnv(e.target.value)}
                    placeholder="FEDNOW_API_KEY"
                    className="w-full px-3 py-2 font-mono uppercase border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">Secret Value / Passphrase</label>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-slate-400">Generate:</span>
                    <button
                      type="button"
                      onClick={() => handleGenerateSecretValue('token')}
                      className="text-[10px] text-violet-600 hover:underline font-semibold"
                    >
                      Token
                    </button>
                    <span className="text-slate-300">&bull;</span>
                    <button
                      type="button"
                      onClick={() => handleGenerateSecretValue('hex')}
                      className="text-[10px] text-violet-600 hover:underline font-semibold"
                    >
                      Hex256
                    </button>
                    <span className="text-slate-300">&bull;</span>
                    <button
                      type="button"
                      onClick={() => handleGenerateSecretValue('passphrase')}
                      className="text-[10px] text-violet-600 hover:underline font-semibold"
                    >
                      Phrase
                    </button>
                  </div>
                </div>
                <textarea
                  required
                  rows={3}
                  value={newSecretValue}
                  onChange={(e) => setNewSecretValue(e.target.value)}
                  placeholder="Paste private key, token, or click Generate above..."
                  className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Operational Description</label>
                <input
                  type="text"
                  value={newSecretDesc}
                  onChange={(e) => setNewSecretDesc(e.target.value)}
                  placeholder="Briefly state intended rail or enclave function..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Environment</label>
                  <select
                    value={newSecretEnvironment}
                    onChange={(e) => setNewSecretEnvironment(e.target.value as any)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="Production">Production</option>
                    <option value="HSM Enclave">HSM Enclave</option>
                    <option value="Staging">Staging</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Rotation (Days)</label>
                  <input
                    type="number"
                    value={newSecretRotationDays}
                    onChange={(e) => setNewSecretRotationDays(Number(e.target.value))}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Sensitivity</label>
                  <select
                    value={newSecretSensitivity}
                    onChange={(e) => setNewSecretSensitivity(e.target.value as any)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold rounded-xl bg-violet-600 hover:bg-violet-500 text-white shadow-sm"
                >
                  Save Secret
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import JSON Modal */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 text-base">Restore Secrets From JSON Backup</h3>
              <button onClick={() => setIsImportModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Paste valid JSON export file content below. This will merge or overwrite your current client-side vault.
            </p>
            <textarea
              rows={8}
              value={importJsonText}
              onChange={(e) => setImportJsonText(e.target.value)}
              placeholder="[ { &quot;id&quot;: &quot;sec-01&quot;, &quot;name&quot;: ... } ]"
              className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-violet-500 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setIsImportModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleImportJson}
                className="px-5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm"
              >
                Restore Vault
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
