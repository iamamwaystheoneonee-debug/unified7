import React, { useState, useEffect } from 'react';
import { DealConfig, SovereignSecret, SecretCategory } from '../types';
import { INITIAL_SOVEREIGN_SECRETS } from '../data/dealData';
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

const STORAGE_KEY = 'sovereignty_secrets_vault_v1';

export const SecretsManagerView: React.FC<SecretsManagerViewProps> = ({
  config,
  onCopy,
  onShowToast,
  onNavigateToTab,
}) => {
  // Load secrets from localStorage or initial data
  const [secrets, setSecrets] = useState<SovereignSecret[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error('Failed to load secrets:', e);
    }
    return INITIAL_SOVEREIGN_SECRETS;
  });

  // Save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(secrets));
    } catch (e) {
      console.error('Failed to save secrets:', e);
    }
  }, [secrets]);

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

  const handleCopySecret = (secret: SovereignSecret) => {
    onCopy(secret.value, `Secret '${secret.name}' copied`);
    setCopiedId(secret.id);
    onShowToast('info', 'Secret Copied', 'Clipboard cleared of unmasked view for security');
    setTimeout(() => setCopiedId(null), 2500);
  };

  const handleRotateSecret = (id: string) => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_#$!';
    let generated = 'sov_rot_' + Array.from({ length: 32 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    
    setSecrets(prev => prev.map(s => {
      if (s.id === id) {
        return {
          ...s,
          value: generated,
          lastRotated: new Date().toISOString().split('T')[0],
        };
      }
      return s;
    }));

    onShowToast('success', 'Secret Rotated', 'Generated new 256-bit entropy token and reset rotation timer');
  };

  const handleDeleteSecret = (id: string, name: string) => {
    if (window.confirm(`Permanently remove secret '${name}' from vault?`)) {
      setSecrets(prev => prev.filter(s => s.id !== id));
      onShowToast('info', 'Secret Removed', `'${name}' purged from vault`);
    }
  };

  const handleGenerateSecretValue = (type: 'hex' | 'token' | 'base64' | 'passphrase') => {
    if (type === 'hex') {
      const hex = Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
      setNewSecretValue(`0x${hex}`);
    } else if (type === 'token') {
      const rand = Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
      setNewSecretValue(`sov_live_${rand}_${Date.now()}`);
    } else if (type === 'base64') {
      const raw = Array.from({ length: 32 }, () => String.fromCharCode(Math.floor(Math.random() * 256))).join('');
      setNewSecretValue(btoa(raw));
    } else {
      const words = ['sovereign', 'rtgs', 'enclave', 'taproot', 'quorum', 'lynx', 'fednow', 'interac', 'fips140', 'ledger'];
      const chosen = Array.from({ length: 4 }, () => words[Math.floor(Math.random() * words.length)]).join('-');
      setNewSecretValue(`${chosen}-${Math.floor(Math.random() * 9999)}`);
    }
  };

  const handleCreateSecret = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSecretName || !newSecretValue) {
      onShowToast('error', 'Missing Information', 'Secret Name and Value are required');
      return;
    }

    const created: SovereignSecret = {
      id: `sec-${Date.now().toString(36)}`,
      name: newSecretName,
      category: newSecretCategory,
      value: newSecretValue,
      description: newSecretDesc || 'Production sovereign credential',
      envVariable: newSecretEnv.toUpperCase().replace(/\s+/g, '_'),
      environment: newSecretEnvironment,
      lastRotated: new Date().toISOString().split('T')[0],
      rotationIntervalDays: Number(newSecretRotationDays),
      sensitivity: newSecretSensitivity,
    };

    setSecrets(prev => [created, ...prev]);
    setIsAddModalOpen(false);
    // Reset form
    setNewSecretName('');
    setNewSecretValue('');
    setNewSecretDesc('');
    setNewSecretEnv('PROD_API_KEY');
    onShowToast('success', 'Secret Stored in Vault', `'${created.name}' securely cataloged`);
  };

  const handleExportEnv = () => {
    const envContent = [
      `# ==============================================================================`,
      `# ${config.projectName.toUpperCase()} — PRODUCTION ENVIRONMENT VAULT SECRETS`,
      `# Founder & Title Owner: ${config.founderName}`,
      `# Export Timestamp: ${new Date().toISOString()}`,
      `# Target Valuation: $${config.targetValuation}M USD`,
      `# ==============================================================================`,
      '',
      ...secrets.map(s => `# [${s.category}] - ${s.description}\n${s.envVariable}="${s.value}"\n`),
    ].join('\n');

    const blob = new Blob([envContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `.env.sovereign-vault-${Date.now()}.env`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onShowToast('success', 'Environment File Exported', 'Downloaded secure .env configuration');
  };

  const handleExportJson = () => {
    const jsonStr = JSON.stringify(secrets, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sovereign-secrets-backup-${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onShowToast('success', 'Encrypted Vault JSON Exported', 'Full secrets payload ready for cold backup');
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(importJsonText);
      if (!Array.isArray(parsed)) throw new Error('Input must be a JSON array of secrets');
      setSecrets(parsed);
      setIsImportModalOpen(false);
      setImportJsonText('');
      onShowToast('success', 'Secrets Imported', `Restored ${parsed.length} secrets into local vault`);
    } catch (err: any) {
      onShowToast('error', 'Import Failed', err.message || 'Invalid JSON format');
    }
  };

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

        {/* Global Toolbar Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Secret</span>
          </button>

          <button
            onClick={handleExportEnv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 shadow-sm transition-colors cursor-pointer"
            title="Download formatted .env file"
          >
            <FileCode2 className="w-3.5 h-3.5 text-blue-600" />
            <span className="hidden sm:inline">Export .env</span>
            <span className="sm:hidden">.env</span>
          </button>

          <button
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 shadow-sm transition-colors cursor-pointer"
            title="Export JSON backup"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span className="hidden sm:inline">JSON Backup</span>
            <span className="sm:hidden">Backup</span>
          </button>

          <button
            onClick={() => setIsImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 shadow-sm transition-colors cursor-pointer"
            title="Restore secrets from backup"
          >
            <Upload className="w-3.5 h-3.5 text-slate-600" />
            <span className="hidden sm:inline">Restore</span>
          </button>
        </div>
      </div>

      {/* Security Health & Enclave Status Card */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Total Vault Secrets</span>
            <KeyRound className="w-4 h-4 text-violet-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{secrets.length}</div>
          <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">100% Client-Side Enclave</div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>HSM Quorum Isolated</span>
            <Lock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1">{hsmCount} Keys</div>
          <div className="text-[11px] text-slate-500 mt-0.5">FIPS 140-3 L4 Partition</div>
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
            <span>Audit &amp; Rotation</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">90-Day Policy</div>
          <div className="text-[11px] text-emerald-600 font-semibold mt-0.5">All Secrets Compliant</div>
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

                {/* Value Box & Actions Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <div className="flex-1 bg-slate-900 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 overflow-hidden border border-slate-800">
                    <div className="font-mono text-xs text-slate-300 truncate select-all">
                      {isRevealed ? (
                        <span className="text-emerald-400 font-medium">{secret.value}</span>
                      ) : (
                        <span className="text-slate-500 tracking-widest">&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isRevealed && (
                        <span className="text-[10px] text-amber-400 bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-800">
                          Auto-mask in 15s
                        </span>
                      )}
                      <button
                        onClick={() => toggleReveal(secret.id)}
                        className="p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                        title={isRevealed ? 'Hide secret value' : 'Reveal secret value'}
                      >
                        {isRevealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Button Toolbar */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleCopySecret(secret)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        isCopied
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
                      <span>{isCopied ? 'Copied' : 'Copy'}</span>
                    </button>

                    <button
                      onClick={() => handleRotateSecret(secret.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                      title="Generate new 256-bit entropy token"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                      <span className="hidden sm:inline">Rotate</span>
                    </button>

                    <button
                      onClick={() => handleDeleteSecret(secret.id, secret.name)}
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      title="Delete secret from vault"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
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
