import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitBranch,
  Globe,
  LogOut,
  RefreshCw,
  Rocket,
  Search,
  UploadCloud,
} from 'lucide-react';

export interface GitHubAuthStatusClient {
  configured: boolean;
  oauthConnected?: boolean;
  tokenConfigured?: boolean;
  connected: boolean;
  user: {
    login: string;
    name: string | null;
    avatarUrl: string | null;
    htmlUrl: string | null;
  } | null;
  scope: string | null;
  redirectUri: string;
}

interface DeployBridgeStatusClient {
  domain: string;
  renderServiceId: string;
  renderApiConfigured: boolean;
  renderDeployHookConfigured: boolean;
  githubWriteTokenConfigured: boolean;
  healthzProbe: {
    httpStatus: number | null;
    finalUrl: string;
    unified7Mode: string | null;
    financialReady: boolean | null;
    error: string | null;
  };
  healthProbe: {
    httpStatus: number | null;
    finalUrl: string;
    unified7Mode: string | null;
    financialReady: boolean | null;
    error: string | null;
  };
  renderService?: {
    id: string;
    name: string;
    suspended: string;
    branch: string | null;
    latestDeploys: Array<{
      id: string;
      status: string;
      commitId?: string | null;
    }>;
  } | null;
  checkedAt: string;
}

export interface KnowledgeMemoryClient {
  repoFullName: string;
  defaultBranch: string;
  githubLogin?: string;
  headCommitSha: string;
  headCommitMessage: string;
  pushedAt: string;
  branchCount: number;
  repoFilePaths: string[];
  appFilePaths: string[];
  fileDigests: Array<{
    path: string;
    source: 'github' | 'app';
    sizeBytes: number;
    summary: string;
    updatedAt: string;
  }>;
  recentCommits: Array<{ sha: string; message: string; author: string; date: string }>;
  accessibleRepos: Array<{
    fullName: string;
    private: boolean;
    defaultBranch: string;
    pushedAt: string;
  }>;
  lastSyncedAt: string;
}

export const GitHubKnowledgeSection: React.FC<{
  sessionId: string;
  authStatus: GitHubAuthStatusClient | null;
  knowledge: KnowledgeMemoryClient | null;
  memoryRevision: number;
  onRefreshAuth: () => Promise<void>;
  onSyncKnowledge: (repo?: string) => Promise<void>;
  onAskAvery: (prompt: string) => void;
  onConnectWallets?: () => Promise<void> | void;
  connectingWallets?: boolean;
  compact?: boolean;
}> = ({
  sessionId,
  authStatus,
  knowledge,
  memoryRevision,
  onRefreshAuth,
  onSyncKnowledge,
  onAskAvery,
  onConnectWallets,
  connectingWallets = false,
  compact = false,
}) => {
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [repoInput, setRepoInput] = useState(
    knowledge?.repoFullName || 'iamamwaystheoneonee-debug/unified7',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'github' | 'app'>('all');
  const [selectedFile, setSelectedFile] = useState<{
    source: 'github' | 'app';
    path: string;
    content: string;
    sizeBytes: number;
  } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [deployStatus, setDeployStatus] = useState<DeployBridgeStatusClient | null>(null);
  const [checkingDeploy, setCheckingDeploy] = useState(false);
  const [deployBusy, setDeployBusy] = useState<'github' | 'render' | null>(null);
  const [bridgeFeedback, setBridgeFeedback] = useState<{
    kind: 'ok' | 'info';
    text: string;
    link?: string;
  } | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const refreshDeployStatus = async () => {
    setCheckingDeploy(true);
    try {
      const res = await fetch('/api/avery/deploy/status', { credentials: 'include' });
      const data = (await res.json()) as { ok?: boolean; status?: DeployBridgeStatusClient };
      if (res.ok && data.ok && data.status) {
        setDeployStatus(data.status);
      }
    } catch {
      // ignore transient probe errors
    } finally {
      setCheckingDeploy(false);
    }
  };

  useEffect(() => {
    void refreshDeployStatus();
  }, []);

  useEffect(() => {
    if (knowledge?.repoFullName) {
      setRepoInput(knowledge.repoFullName);
    }
  }, [knowledge?.repoFullName]);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setOauthError(null);
        void onRefreshAuth().then(() => onSyncKnowledge(repoInput));
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setOauthError(event.data.error || 'GitHub authentication failed');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onRefreshAuth, onSyncKnowledge, repoInput]);

  const handleConnectGitHub = async () => {
    setOauthError(null);
    setConnecting(true);
    try {
      const response = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        throw new Error(data.error || 'GitHub OAuth credentials not configured yet.');
      }

      const popup = window.open(data.url, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setOauthError('Please allow popups for this site to connect your GitHub account.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await onRefreshAuth();
        await onSyncKnowledge(repoInput);
      }, 500);
    } catch (err) {
      setConnecting(false);
      setOauthError(err instanceof Error ? err.message : 'Unable to start GitHub OAuth.');
    }
  };

  const handleDisconnectGitHub = async () => {
    setOauthError(null);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      await onRefreshAuth();
    } catch {
      setOauthError('Unable to disconnect GitHub session.');
    }
  };

  const handleManualSync = async (targetRepo?: string) => {
    setSyncing(true);
    try {
      await onSyncKnowledge(targetRepo ?? repoInput);
    } finally {
      setSyncing(false);
    }
  };

  const handleApplyDrivePatchToGitHub = async () => {
    setDeployBusy('github');
    setBridgeFeedback(null);
    try {
      const res = await fetch('/api/avery/github/apply-update', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          repo: repoInput,
          presetId: 'fix-google-drive-hub',
          branch: 'fix/truthful-drive-hub',
          openPr: true,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        commitSha?: string;
        prUrl?: string | null;
        prNumber?: number | null;
        commitUrl?: string | null;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setBridgeFeedback({
          kind: 'info',
          text: data.error || 'GitHub write requires GitHub OAuth sign-in or GITHUB_TOKEN in Settings > Secrets.',
        });
        return;
      }
      setBridgeFeedback({
        kind: 'ok',
        text: `Applied GoogleDriveFolderHub fix on branch fix/truthful-drive-hub (${(data.commitSha || '').slice(0, 10)})${data.prNumber ? ` · PR #${data.prNumber}` : ''}`,
        link: data.prUrl || data.commitUrl || undefined,
      });
      await onSyncKnowledge(repoInput);
    } catch {
      setBridgeFeedback({
        kind: 'info',
        text: 'Unable to push GitHub update right now.',
      });
    } finally {
      setDeployBusy(null);
    }
  };

  const handleTriggerRenderDeploy = async () => {
    setDeployBusy('render');
    setBridgeFeedback(null);
    try {
      const res = await fetch('/api/avery/deploy/render', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setBridgeFeedback({
          kind: 'info',
          text: data.error || 'Add RENDER_API_KEY or RENDER_DEPLOY_HOOK_URL in Settings > Secrets to deploy to Render.',
        });
        return;
      }
      setBridgeFeedback({
        kind: 'ok',
        text: data.message || 'Render deploy triggered for www.sovereigns.ca.',
      });
      await refreshDeployStatus();
    } catch {
      setBridgeFeedback({
        kind: 'info',
        text: 'Unable to reach Render deploy endpoint.',
      });
    } finally {
      setDeployBusy(null);
    }
  };

  const handleOpenFile = async (source: 'github' | 'app', filePath: string) => {
    setLoadingFile(true);
    try {
      const params = new URLSearchParams({
        sessionId,
        source,
        path: filePath,
        repo: knowledge?.repoFullName || repoInput,
      });
      const res = await fetch(`/api/avery/github/file?${params.toString()}`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.ok && data.file) {
        setSelectedFile(data.file);
      }
    } finally {
      setLoadingFile(false);
    }
  };

  const callbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';

  const filteredFiles = useMemo(() => {
    if (!knowledge) return [];
    const q = searchQuery.trim().toLowerCase();
    const list: Array<{ source: 'github' | 'app'; path: string }> = [];
    if (sourceFilter === 'all' || sourceFilter === 'app') {
      for (const p of knowledge.appFilePaths) {
        if (!q || p.toLowerCase().includes(q)) list.push({ source: 'app', path: p });
      }
    }
    if (sourceFilter === 'all' || sourceFilter === 'github') {
      for (const p of knowledge.repoFilePaths) {
        if (!q || p.toLowerCase().includes(q)) list.push({ source: 'github', path: p });
      }
    }
    return list.slice(0, compact ? 40 : 100);
  }, [knowledge, searchQuery, sourceFilter, compact]);

  return (
    <div
      className={
        compact
          ? 'space-y-3'
          : 'border border-white/10 rounded-xl bg-[#11141B] p-5 space-y-5'
      }
    >
      {/* Header & GitHub OAuth Connect */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FolderGit2 className="w-4 h-4 text-[#D4A373]" />
            <h2 className={compact ? 'text-xs font-semibold text-[#F3F1EC]' : 'text-sm font-semibold text-[#F3F1EC]'}>
              Real-Time GitHub & Full App Memory Sync
            </h2>
          </div>
          <p className="text-[11px] text-[#9BA1AC]">
            {authStatus?.connected && authStatus.user
              ? `Connected to GitHub as @${authStatus.user.login} · UNIFIED7 Trust Mesh & private file sync active`
              : 'Live repo sync active · Connect via GitHub OAuth or UNIFIED7 Trust Mesh adapter'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onConnectWallets && (
            <button
              type="button"
              disabled={connectingWallets}
              onClick={() => void onConnectWallets()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#D4A373] text-[#0B0D11] rounded-lg hover:bg-[#dfb387] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {connectingWallets ? 'Connecting Assets...' : 'Connect Wallets & Assets'}
            </button>
          )}
          {authStatus?.connected ? (
            <button
              type="button"
              onClick={() => void handleDisconnectGitHub()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181C25] border border-white/10 text-[#C7CCD6] hover:text-rose-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Disconnect @{authStatus.user?.login || 'GitHub'}
            </button>
          ) : (
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleConnectGitHub()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181C25] border border-[#D4A373]/40 text-[#E8C59E] rounded-lg hover:border-[#D4A373] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              {connecting ? 'Connecting GitHub...' : 'Connect GitHub'}
            </button>
          )}
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleManualSync()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181C25] border border-white/10 text-[#F3F1EC] rounded-lg hover:bg-[#232936] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Live Now'}
          </button>
        </div>
      </div>

      {oauthError && (
        <div className="rounded-lg bg-amber-950/40 border border-amber-500/30 px-3 py-2 text-xs text-amber-200 space-y-1.5">
          <p>{oauthError}</p>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#C7CCD6]">
            <span>OAuth Callback URL:</span>
            <code className="font-mono bg-[#0B0D11] px-2 py-0.5 rounded border border-white/10">
              {callbackUrl}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(callbackUrl);
                setCopiedCallback(true);
                setTimeout(() => setCopiedCallback(false), 1800);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#181C25] border border-white/10 rounded text-[#F3F1EC]"
            >
              {copiedCallback ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copiedCallback ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {/* Repository Switcher + Live Sync Telemetry */}
      <div className="space-y-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleManualSync(repoInput);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="owner/repo (e.g. iamamwaystheoneonee-debug/unified7)"
            className="flex-1 min-w-[160px] bg-[#141821] border border-white/10 rounded-lg px-3 py-1.5 text-xs font-mono text-[#F3F1EC] placeholder:text-[#6E7582]"
          />
          {knowledge && knowledge.accessibleRepos.length > 1 && (
            <select
              aria-label="Switch GitHub Repository"
              value={knowledge.repoFullName}
              onChange={(e) => {
                setRepoInput(e.target.value);
                void handleManualSync(e.target.value);
              }}
              className="bg-[#141821] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#F3F1EC]"
            >
              {knowledge.accessibleRepos.map((r) => (
                <option key={r.fullName} value={r.fullName}>
                  {r.fullName} {r.private ? '(private)' : ''}
                </option>
              ))}
            </select>
          )}
          <button
            type="submit"
            disabled={syncing}
            className="px-3 py-1.5 text-xs font-medium bg-[#1E2430] border border-white/10 text-[#E8C59E] rounded-lg hover:border-[#D4A373]/50 whitespace-nowrap"
          >
            Sync Repo
          </button>
        </form>

        {knowledge && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-lg bg-[#141821] border border-white/[0.08] px-3 py-2">
              <div className="text-[#9BA1AC] flex items-center gap-1">
                <GitBranch className="w-3 h-3 text-[#D4A373]" />
                Repo & HEAD
              </div>
              <div className="font-mono text-[#F3F1EC] truncate mt-0.5" title={knowledge.headCommitMessage}>
                {knowledge.defaultBranch} · {knowledge.headCommitSha}
              </div>
            </div>
            <div className="rounded-lg bg-[#141821] border border-white/[0.08] px-3 py-2">
              <div className="text-[#9BA1AC]">GitHub Files Indexed</div>
              <div className="font-mono tabular-nums text-[#F3F1EC] mt-0.5">
                {knowledge.repoFilePaths.length} files · {knowledge.branchCount} branches
              </div>
            </div>
            <div className="rounded-lg bg-[#141821] border border-white/[0.08] px-3 py-2">
              <div className="text-[#9BA1AC]">Local App Files</div>
              <div className="font-mono tabular-nums text-[#F3F1EC] mt-0.5">
                {knowledge.appFilePaths.length} runtime files
              </div>
            </div>
            <div className="rounded-lg bg-[#141821] border border-white/[0.08] px-3 py-2">
              <div className="text-[#9BA1AC] flex items-center gap-1">
                <Database className="w-3 h-3 text-emerald-400" />
                Encrypted Vault
              </div>
              <div className="font-mono tabular-nums text-[#F3F1EC] mt-0.5">
                rev #{memoryRevision} · {new Date(knowledge.lastSyncedAt).toLocaleTimeString()}
              </div>
            </div>
          </div>
        )}

        {/* Direct GitHub Updates · Render · www.sovereigns.ca Live Bridge */}
        <div className="rounded-lg bg-[#141821] border border-white/10 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F3F1EC]">
                <Globe className="w-3.5 h-3.5 text-[#D4A373]" />
                <span>Direct Update Pipeline · GitHub → Render → www.sovereigns.ca</span>
              </div>
              <p className="text-[11px] font-mono text-[#9BA1AC]">
                {deployStatus
                  ? `www.sovereigns.ca · healthz HTTP ${deployStatus.healthzProbe.httpStatus ?? 'offline'} (${deployStatus.healthzProbe.unified7Mode || 'unknown'}) · health HTTP ${deployStatus.healthProbe.httpStatus ?? 'offline'}${deployStatus.healthProbe.error ? ` (${deployStatus.healthProbe.error})` : ''}`
                  : 'Checking www.sovereigns.ca and Render service readiness...'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={checkingDeploy}
                onClick={() => void refreshDeployStatus()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#1A1E28] border border-white/10 text-[#F3F1EC] rounded hover:bg-[#232936] disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${checkingDeploy ? 'animate-spin' : ''}`} />
                Probe Domain
              </button>
              <button
                type="button"
                disabled={deployBusy !== null}
                onClick={() => void handleApplyDrivePatchToGitHub()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#231D15] border border-[#D4A373]/40 text-[#E8C59E] rounded hover:border-[#D4A373] disabled:opacity-50 whitespace-nowrap"
              >
                <UploadCloud className="w-3 h-3" />
                {deployBusy === 'github' ? 'Pushing...' : 'Push Drive Fix PR'}
              </button>
              <button
                type="button"
                disabled={deployBusy !== null}
                onClick={() => void handleTriggerRenderDeploy()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#D4A373] text-[#0B0D11] rounded hover:bg-[#dfb387] disabled:opacity-50 whitespace-nowrap"
              >
                <Rocket className="w-3 h-3" />
                {deployBusy === 'render' ? 'Deploying...' : 'Deploy Render'}
              </button>
            </div>
          </div>

          {deployStatus && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-mono text-[#9BA1AC] border-t border-white/[0.06] pt-2">
              <span>
                GitHub Write:{' '}
                <strong className={authStatus?.connected ? 'text-emerald-400' : 'text-amber-300'}>
                  {authStatus?.connected ? 'Ready' : 'Connect GitHub OAuth or GITHUB_TOKEN'}
                </strong>
              </span>
              <span>
                Render ({deployStatus.renderServiceId}):{' '}
                <strong
                  className={
                    deployStatus.renderApiConfigured || deployStatus.renderDeployHookConfigured
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                  }
                >
                  {deployStatus.renderService?.latestDeploys?.[0]
                    ? `${deployStatus.renderService.latestDeploys[0].status} (${deployStatus.renderService.latestDeploys[0].id})`
                    : deployStatus.renderApiConfigured || deployStatus.renderDeployHookConfigured
                      ? 'API Ready'
                      : 'Needs RENDER_API_KEY or Hook Secret'}
                </strong>
              </span>
            </div>
          )}

          {bridgeFeedback && (
            <div
              className={`rounded px-2.5 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2 border ${
                bridgeFeedback.kind === 'ok'
                  ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
                  : 'bg-amber-950/40 border-amber-500/30 text-amber-200'
              }`}
            >
              <span>{bridgeFeedback.text}</span>
              {bridgeFeedback.link && (
                <a
                  href={bridgeFeedback.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline text-[#D4A373] whitespace-nowrap"
                >
                  Open on GitHub
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Live File Search & Code Inspector */}
      {knowledge && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-[#6E7582] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search GitHub & local app files in Avery's memory..."
                className="w-full bg-[#141821] border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#F3F1EC] placeholder:text-[#6E7582]"
              />
            </div>
            <div className="flex items-center p-0.5 bg-[#141821] border border-white/10 rounded-lg text-[11px]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'github', label: `GitHub (${knowledge.repoFilePaths.length})` },
                  { id: 'app', label: `App (${knowledge.appFilePaths.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                    sourceFilter === tab.id
                      ? 'bg-[#222733] text-[#F3F1EC]'
                      : 'text-[#9BA1AC] hover:text-[#F3F1EC]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div
              className={`lg:col-span-5 border border-white/10 rounded-lg bg-[#0F1218] divide-y divide-white/[0.06] overflow-y-auto ${
                compact ? 'max-h-40' : 'max-h-64'
              }`}
            >
              {filteredFiles.length === 0 ? (
                <p className="p-3 text-xs text-[#9BA1AC]">No matching files found.</p>
              ) : (
                filteredFiles.map((item) => (
                  <button
                    key={`${item.source}:${item.path}`}
                    type="button"
                    onClick={() => void handleOpenFile(item.source, item.path)}
                    className={`w-full text-left px-3 py-2 text-[11px] flex items-center justify-between gap-2 transition-colors ${
                      selectedFile?.path === item.path && selectedFile?.source === item.source
                        ? 'bg-[#1D222E] text-[#F3F1EC]'
                        : 'text-[#C7CCD6] hover:bg-white/[0.03]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <FileCode2 className="w-3 h-3 text-[#D4A373] shrink-0" />
                      <span className="font-mono truncate">{item.path}</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#6E7582] uppercase shrink-0">
                      {item.source}
                    </span>
                  </button>
                ))
              )}
            </div>

            <div
              className={`lg:col-span-7 border border-white/10 rounded-lg bg-[#0F1218] p-3 overflow-auto ${
                compact ? 'max-h-40' : 'max-h-64'
              }`}
            >
              {loadingFile ? (
                <p className="text-xs text-[#9BA1AC]">Reading live file and persisting to Avery memory...</p>
              ) : selectedFile ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                    <span className="font-mono text-[11px] text-[#D4A373] truncate">
                      [{selectedFile.source}] {selectedFile.path} ({selectedFile.sizeBytes} bytes)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onAskAvery(
                          `Inspect ${selectedFile.path} from ${selectedFile.source === 'github' ? knowledge.repoFullName : 'the running app'} and explain how it connects to our UNIFIED7 architecture.`,
                        )
                      }
                      className="px-2 py-1 text-[11px] font-medium bg-[#231D15] border border-[#D4A373]/40 text-[#E8C59E] rounded hover:border-[#D4A373] whitespace-nowrap"
                    >
                      Ask Avery About File
                    </button>
                  </div>
                  <pre className="font-mono text-[11px] text-[#D5D9E0] whitespace-pre-wrap break-words leading-relaxed">
                    {selectedFile.content.slice(0, 6000)}
                  </pre>
                </div>
              ) : (
                <div className="space-y-2 text-xs text-[#9BA1AC]">
                  <p className="text-[#F3F1EC] font-medium">Recent GitHub Commits ({knowledge.repoFullName})</p>
                  {knowledge.recentCommits.slice(0, 5).map((c) => (
                    <div key={c.sha} className="border-b border-white/[0.06] pb-1.5 text-[11px]">
                      <span className="font-mono text-[#D4A373] mr-2">{c.sha}</span>
                      <span className="text-[#D5D9E0]">{c.message}</span>
                    </div>
                  ))}
                  <p className="text-[11px] pt-1">
                    Select any GitHub or local app file on the left to inspect its live contents and store it in Avery&apos;s encrypted memory.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
import { studioFetch as fetch } from '../lib/public-studio';
