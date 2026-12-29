import React, { useEffect, useMemo, useState } from 'react';
import { Download, Play, RefreshCw, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import type { LearnedSkillRecord } from '../lib/avery-app-operator';
import type { ClientHardwareReport, RenderTier } from '../lib/avery-hardware';
import { UNIFIED7_COMPOUNDING_PLAYS } from '../lib/avery-unified7-bridge';
import {
  GitHubKnowledgeSection,
  type GitHubAuthStatusClient,
  type KnowledgeMemoryClient,
} from './GitHubKnowledgeSection';

export interface SbomComponent {
  name: string;
  version: string;
  license: string;
  commercialAllowed: boolean;
  runtimeScope: string;
  notes: string;
}

export interface Unified7Info {
  repo: string;
  defaultBranch: string;
  syncedAt: string;
  source: string;
  existingAveryAssets: string[];
  agents: Array<{ id: string; role: string; access: string; capabilities: string[] }>;
  constraints: string[];
  blockersSummary: string[];
  commitHead: string;
  branchCount: number;
}

export interface UpgradeArtifact {
  path: string;
  content: string;
  bytes: number;
}

export interface MemoryTurnClient {
  id: string;
  role: 'user' | 'avery';
  text: string;
  source: 'gemini' | 'local-fallback' | 'vision';
  timestamp: string;
}

export interface MemoryFactClient {
  id: string;
  category: string;
  text: string;
  pinned?: boolean;
  updatedAt: string;
}

export interface TrustPolicyClient {
  sessionId: string;
  mode: 'manual-challenge' | 'trust-mesh-auto';
  maxPerTxUsd: number;
  maxDailyUsd: number;
  maxSlippageBps: number;
  allowedActions: ExecutionIntentClient['action'][];
  delegatedWallet?: string;
  mandateId: string;
  mandateDigest: string;
  updatedAt: string;
}

export interface LivePortfolioSnapshotClient {
  sessionId: string;
  updatedAt: string;
  wallets: Array<{
    id: string;
    address: string;
    chainType: 'evm' | 'solana' | 'bitcoin';
    label: string;
    addedAt: string;
    source?: 'unified7-github' | 'browser-wallet' | 'manual';
    whitelisted?: boolean;
  }>;
  spotQuotes: Record<
    string,
    { symbol: string; priceUsd: number; change24hPct: number | null; source: string }
  >;
  spotFeedStatus: 'live' | 'unavailable';
  tiles: Array<{
    id: string;
    title: string;
    network: string;
    asset: string;
    balance: number;
    usdValue: number | null;
    status: 'live' | 'rpc-unavailable';
    addressShort: string;
  }>;
  totalLiquidUsd: number | null;
  summaryText: string;
  unified7Profile?: {
    owner: string;
    repository: string;
    ensDomain: string;
    solDomain: string;
    tier: string;
    kycLevel: string;
    trustMeshConnected: boolean;
    connectedAt: string;
    gatewayUrl: string;
    gatewayStatus: 'online' | 'unreachable';
  } | null;
  connectedRails?: Array<{
    id: string;
    network: string;
    badge: string;
    label: string;
    refShort: string;
    purpose: string;
    whitelisted: boolean;
    statusLabel?: string;
  }>;
}

export interface ExecutionIntentClient {
  id: string;
  sessionId: string;
  action:
    | 'swap'
    | 'trade'
    | 'exchange'
    | 'send'
    | 'transfer'
    | 'rebalance'
    | 'harvest'
    | 'onramp'
    | 'offramp'
    | 'wire'
    | 'invest';
  fromAsset: string;
  toAsset: string;
  amount: number;
  estimatedUsd?: number | null;
  recipientAddress?: string;
  maxSlippageBps: number;
  network: string;
  targetModule:
    | 'TradeWidget'
    | 'SmartRebalanceWidget'
    | 'AaveV3Panel'
    | 'EarnRewards'
    | 'PlaidLinkModal'
    | 'CashTransferModal'
    | 'SendReceiveModal'
    | 'WiseCardDashboard'
    | 'YieldOptimizationView';
  rationale: string;
  origin: 'user-voice' | 'user-chat' | 'tray-builder';
  status: 'PENDING_USER_APPROVAL' | 'VERIFYING_TRUST' | 'AUTHORIZED_HANDOFF' | 'REJECTED' | 'EXPIRED';
  backgroundStatus?: 'IDLE' | 'VERIFYING_IN_BACKGROUND' | 'VERIFIED_AND_EXECUTED' | 'ESCALATED_MANUAL';
  trustVerification?: {
    verifiedBy: 'UNIFIED7-Trust-System';
    mode: 'manual-challenge' | 'trust-mesh-auto';
    principalRecognition: 'voice-live-recognition' | 'authenticated-session' | 'console-submission';
    checksPassed: string[];
    escalatedReason?: string;
    latencyMs: number;
    rolling24hUsedUsd: number;
    verifiedAt: string;
  };
  challengeCode: string;
  guardrails: {
    withinMaxOrderCap: boolean;
    withinSlippageCap: boolean;
    allowlistedAssets: boolean;
    allowlistedNetwork: boolean;
    autonomousExecutionBlocked: boolean;
    requiresExplicitUserConfirmation: boolean;
    custodyMode: 'non-custodial-unified7-handoff';
  };
  createdAt: string;
  expiresAt: string;
  resolvedAt?: string;
  handoffReceipt?: {
    dispatchedTo: string;
    authorizedBy: string;
    verifiedAt: string;
    verificationDigest: string;
    note: string;
  };
}

interface CapabilityItem {
  id: number;
  title: string;
  status: 'Active in Studio' | 'Worker Blueprint Ready' | 'External GPU / Git Blocker';
  implementation: string;
}

const CAPABILITY_MATRIX: CapabilityItem[] = [
  {
    id: 1,
    title: 'Photorealistic original female digital human',
    status: 'Active in Studio',
    implementation: 'REID AI studio lighting, RoomEnvironment IBL, physical skin sheen, layered hair, and tailored attire.',
  },
  {
    id: 2,
    title: 'Full 3D body, face, eyes, hands and natural movement',
    status: 'Active in Studio',
    implementation: 'Articulated cranium, eyelids, saccadic irises, breathing torso, arms, and 10 articulated fingers.',
  },
  {
    id: 3,
    title: 'Real-time lip synchronization and facial expressions',
    status: 'Active in Studio',
    implementation: 'Web Audio AnalyserNode + phoneme-to-viseme driver animating jaw, lips, brows, and VRM expressions.',
  },
  {
    id: 4,
    title: 'Natural expressive female voice',
    status: 'Active in Studio',
    implementation: 'Server-side Gemini 3.8 Flash Lite TTS (Kore) with automatic neural female SpeechSynthesis fallback.',
  },
  {
    id: 5,
    title: 'Continuous two-way conversation with interruption handling',
    status: 'Active in Studio',
    implementation: 'Continuous SpeechRecognition paired with Web Audio RMS acoustic VAD for immediate speech barge-in.',
  },
  {
    id: 6,
    title: 'Camera and screen understanding with explicit permissions',
    status: 'Active in Studio',
    implementation: 'Opt-in getUserMedia camera and getDisplayMedia screen streams analyzed via Gemini multimodal vision.',
  },
  {
    id: 7,
    title: 'Persistent encrypted memory and cross-device synchronization',
    status: 'Active in Studio',
    implementation: 'AES-256-GCM session-keyed vault on Express server with revision CAS and localStorage offline mirror.',
  },
  {
    id: 8,
    title: 'Integration with all authorized UNIFIED7 modules',
    status: 'Active in Studio',
    implementation: 'Read-only inspection plus human-gated non-custodial execution handoff to TradeWidget, SmartRebalanceWidget, and EarnRewards.',
  },
  {
    id: 9,
    title: 'Engineering agent coordination',
    status: 'Active in Studio',
    implementation: 'Live 7-agent registry orchestration (infrastructure, operations, integration, wallet, storage, recovery, security).',
  },
  {
    id: 10,
    title: 'Local AI and offline fallback',
    status: 'Active in Studio',
    implementation: 'Deterministic local fallback brain + browser synthesis in web runtime; Ollama/Qwen2.5 worker in Docker stack.',
  },
  {
    id: 11,
    title: 'Full-screen and floating assistant interfaces',
    status: 'Active in Studio',
    implementation: 'Full studio stage with collapsible dock plus floating bottom-right 3D assistant over workspace views.',
  },
  {
    id: 12,
    title: 'Android, Windows and browser compatibility',
    status: 'Active in Studio',
    implementation: 'Responsive layout, Capacitor-compatible WebGL2 canvas, and platform detection across OS targets.',
  },
  {
    id: 13,
    title: 'Automatic dependency and model installation',
    status: 'Worker Blueprint Ready',
    implementation: 'Docker Compose entrypoint auto-pulls Qwen2.5 + existing ops/avery/install-open-source.mjs SHA-1 verifier.',
  },
  {
    id: 14,
    title: 'CPU and GPU hardware detection',
    status: 'Active in Studio',
    implementation: 'Client WebGL2/WebGPU/CPU probe plus Node ops/avery/hardware-detect.mjs NVIDIA/VRAM classifier.',
  },
  {
    id: 15,
    title: 'Adaptive rendering and inference performance',
    status: 'Active in Studio',
    implementation: 'Dynamic pixel ratio, shadow toggle, and Software-GL afterDraw frame pacing across 4 render tiers.',
  },
  {
    id: 16,
    title: 'Docker services and deployment configuration',
    status: 'Worker Blueprint Ready',
    implementation: 'Isolated ops/avery/docker-compose.ai.yml (pgvector, Ollama, LiveKit, inference worker) separate from Render.',
  },
  {
    id: 17,
    title: 'Health monitoring and automatic recovery',
    status: 'Active in Studio',
    implementation: '/api/healthz and /api/health probes, WebGL context-loss handler, and Docker healthcheck restart policies.',
  },
  {
    id: 18,
    title: 'Complete automated regression and integration testing',
    status: 'External GPU / Git Blocker',
    implementation: 'Local npm run test:avery passes; GitHub branch push & GPU MuseTalk CI require repository credentials and GPU runner.',
  },
];

export const CapabilitiesView: React.FC<{ unified7: Unified7Info | null }> = ({ unified7 }) => {
  const [filter, setFilter] = useState<'all' | CapabilityItem['status']>('all');
  const filtered = useMemo(
    () => (filter === 'all' ? CAPABILITY_MATRIX : CAPABILITY_MATRIX.filter((c) => c.status === filter)),
    [filter],
  );

  return (
    <div className="max-w-6xl mx-auto px-6 py-10 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs text-[#D4A373] tracking-wide mb-2">
            UNIFIED7 Avery Digital Human Upgrade · 18-Point Scope
          </p>
          <h1 className="font-display text-3xl md:text-4xl text-[#F3F1EC] text-balance">
            Verified Capability & Integration Matrix
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#14171E] border border-white/10 rounded-lg">
          {(['all', 'Active in Studio', 'Worker Blueprint Ready', 'External GPU / Git Blocker'] as const).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === tab
                    ? 'bg-[#222733] text-[#F3F1EC]'
                    : 'text-[#9BA1AC] hover:text-[#F3F1EC]'
                }`}
              >
                {tab === 'all' ? 'All (18)' : tab}
              </button>
            ),
          )}
        </div>
      </div>

      <div className="overflow-x-auto border border-white/10 rounded-xl bg-[#11141B]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-white/10 text-xs text-[#9BA1AC]">
              <th className="py-3.5 px-4 font-medium w-14">No.</th>
              <th className="py-3.5 px-4 font-medium">Requirement</th>
              <th className="py-3.5 px-4 font-medium w-52">Verification State</th>
              <th className="py-3.5 px-4 font-medium">Grounded Implementation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06] text-sm">
            {filtered.map((item) => (
              <tr key={item.id} className="hover:bg-white/[0.02] transition-colors">
                <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#9BA1AC]">
                  {String(item.id).padStart(2, '0')}
                </td>
                <td className="py-3.5 px-4 font-medium text-[#F3F1EC]">{item.title}</td>
                <td className="py-3.5 px-4 text-xs">
                  <span
                    className={
                      item.status === 'Active in Studio'
                        ? 'text-emerald-400'
                        : item.status === 'Worker Blueprint Ready'
                          ? 'text-[#D4A373]'
                          : 'text-amber-400'
                    }
                  >
                    {item.status}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-[#9BA1AC]">{item.implementation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {unified7 && (
        <div className="border border-white/10 rounded-xl bg-[#11141B] p-6 space-y-4">
          <h2 className="font-display text-xl text-[#F3F1EC]">
            Preserved UNIFIED7 Avery Modules ({unified7.repo})
          </h2>
          <p className="text-xs text-[#9BA1AC]">
            Branch baseline: {unified7.defaultBranch} · Sync source: {unified7.source} · {unified7.branchCount} branches inspected
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs text-[#C7CCD6]">
            {unified7.existingAveryAssets.map((asset) => (
              <div key={asset} className="py-2 border-b border-white/[0.06] font-mono">
                {asset}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const ArchitectureView: React.FC<{
  sbom: SbomComponent[];
  artifacts: UpgradeArtifact[];
}> = ({ sbom, artifacts }) => {
  const [licenseFilter, setLicenseFilter] = useState<'all' | 'commercial' | 'flagged'>('all');
  const [selectedArtifact, setSelectedArtifact] = useState<string>(artifacts[0]?.path || '');

  const visibleSbom = useMemo(() => {
    if (licenseFilter === 'commercial') return sbom.filter((c) => c.commercialAllowed);
    if (licenseFilter === 'flagged') return sbom.filter((c) => !c.commercialAllowed);
    return sbom;
  }, [sbom, licenseFilter]);

  const currentArtifact =
    artifacts.find((a) => a.path === selectedArtifact) || artifacts[0] || null;

  const downloadFile = (name: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name.split('/').pop() || 'artifact.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-10 space-y-12">
      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <p className="text-xs text-[#D4A373] mb-2">
              CycloneDX 1.5 SBOM · Commercial License Verification
            </p>
            <h1 className="font-display text-3xl text-[#F3F1EC] text-balance">
              Open-Source Stack & Licensing Audit
            </h1>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#14171E] border border-white/10 rounded-lg">
            {(
              [
                { id: 'all', label: `All (${sbom.length})` },
                { id: 'commercial', label: 'Commercial Safe' },
                { id: 'flagged', label: 'Restricted / Excluded' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLicenseFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  licenseFilter === tab.id
                    ? 'bg-[#222733] text-[#F3F1EC]'
                    : 'text-[#9BA1AC] hover:text-[#F3F1EC]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border border-white/10 rounded-xl bg-[#11141B]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs text-[#9BA1AC]">
                <th className="py-3 px-4 font-medium">Component</th>
                <th className="py-3 px-4 font-medium">Pinned Version</th>
                <th className="py-3 px-4 font-medium">License</th>
                <th className="py-3 px-4 font-medium">Commercial Use</th>
                <th className="py-3 px-4 font-medium">Isolation & Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-xs">
              {visibleSbom.map((comp) => (
                <tr key={comp.name} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4 font-medium text-sm text-[#F3F1EC]">{comp.name}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[#C7CCD6]">{comp.version}</td>
                  <td className="py-3 px-4 text-[#C7CCD6]">{comp.license}</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1.5">
                      {comp.commercialAllowed ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Permitted</span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                          <span className="text-amber-400">Excluded from Prod</span>
                        </>
                      )}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[#9BA1AC]">
                    {comp.runtimeScope} · {comp.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl text-[#F3F1EC]">
              Exportable UNIFIED7 Branch Upgrade Files
            </h2>
            <p className="text-xs text-[#9BA1AC] mt-1">
              Ready to commit onto a dedicated feature branch inside iamamwaystheoneonee-debug/unified7.
            </p>
          </div>
          {currentArtifact && (
            <button
              type="button"
              onClick={() => downloadFile(currentArtifact.path, currentArtifact.content)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#D4A373] text-[#0B0D11] rounded-lg hover:bg-[#dfb387] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download {currentArtifact.path.split('/').pop()}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 border border-white/10 rounded-xl bg-[#11141B] overflow-hidden">
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/10 divide-y divide-white/[0.06]">
            {artifacts.map((art) => (
              <button
                key={art.path}
                type="button"
                onClick={() => setSelectedArtifact(art.path)}
                className={`w-full text-left px-4 py-3 text-xs transition-colors ${
                  currentArtifact?.path === art.path
                    ? 'bg-[#1B202B] text-[#F3F1EC]'
                    : 'text-[#9BA1AC] hover:bg-white/[0.02] hover:text-[#F3F1EC]'
                }`}
              >
                <div className="font-mono truncate">{art.path}</div>
                <div className="text-[11px] text-[#6E7582] tabular-nums mt-0.5">
                  {art.bytes} bytes
                </div>
              </button>
            ))}
          </div>
          <div className="lg:col-span-8 p-4 overflow-x-auto max-h-[420px]">
            <pre className="font-mono text-xs text-[#D5D9E0] leading-relaxed whitespace-pre">
              {currentArtifact?.content || 'Loading upgrade artifact...'}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
};

export const ReadinessView: React.FC<{
  hardware: ClientHardwareReport;
  tierOverride: RenderTier | 'auto';
  onTierChange: (tier: RenderTier | 'auto') => void;
  unified7: Unified7Info | null;
  healthStatus: { ok: boolean; geminiConfigured: boolean; uptimeSeconds?: number } | null;
  onRefresh: () => void;
  sessionId: string;
  githubAuth: GitHubAuthStatusClient | null;
  knowledge: KnowledgeMemoryClient | null;
  memoryRevision: number;
  onRefreshGitHubAuth: () => Promise<void>;
  onSyncKnowledge: (repo?: string) => Promise<void>;
  onAskAvery: (prompt: string) => void;
  onConnectWallets?: () => Promise<void> | void;
  connectingWallets?: boolean;
}> = ({
  hardware,
  tierOverride,
  onTierChange,
  unified7,
  healthStatus,
  onRefresh,
  sessionId,
  githubAuth,
  knowledge,
  memoryRevision,
  onRefreshGitHubAuth,
  onSyncKnowledge,
  onAskAvery,
  onConnectWallets,
  connectingWallets = false,
}) => {
  return (
    <div className="max-w-6xl mx-auto px-6 py-10 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs text-[#D4A373] mb-2">
            Hardware Detection · Agent Coordination · Honest Blockers
          </p>
          <h1 className="font-display text-3xl text-[#F3F1EC]">
            System Readiness & Deployment Evidence
          </h1>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#181C25] border border-white/10 text-[#F3F1EC] rounded-lg hover:bg-[#222733] transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Re-check Health & Repo
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="border border-white/10 rounded-xl bg-[#11141B] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl text-[#F3F1EC]">Adaptive Client Hardware</h2>
            <select
              aria-label="Adaptive Rendering Tier"
              value={tierOverride}
              onChange={(e) => onTierChange(e.target.value as RenderTier | 'auto')}
              className="bg-[#181C25] border border-white/10 text-xs text-[#F3F1EC] rounded-lg px-3 py-1.5"
            >
              <option value="auto">Auto ({hardware.tier})</option>
              <option value="high">High (2x DPR · Shadows)</option>
              <option value="balanced">Balanced (1.5x DPR)</option>
              <option value="eco">Eco (1x DPR · Low Power)</option>
              <option value="software">Software WebGL Paced</option>
            </select>
          </div>
          <dl className="grid grid-cols-2 gap-y-3 text-xs pt-2">
            <dt className="text-[#9BA1AC]">Target OS</dt>
            <dd className="text-[#F3F1EC] font-mono">{hardware.platform}</dd>
            <dt className="text-[#9BA1AC]">Logical CPU Cores</dt>
            <dd className="text-[#F3F1EC] font-mono tabular-nums">{hardware.cpuCores}</dd>
            <dt className="text-[#9BA1AC]">Device Memory</dt>
            <dd className="text-[#F3F1EC] font-mono tabular-nums">
              {hardware.deviceMemoryGb ? `${hardware.deviceMemoryGb} GB` : 'Browser Restricted'}
            </dd>
            <dt className="text-[#9BA1AC]">GPU Renderer</dt>
            <dd className="text-[#F3F1EC] font-mono truncate" title={hardware.gpuRenderer}>
              {hardware.gpuRenderer}
            </dd>
            <dt className="text-[#9BA1AC]">WebGL2 / WebGPU</dt>
            <dd className="text-[#F3F1EC] font-mono">
              {hardware.webgl2Available ? 'WebGL2 Ready' : 'Unavailable'} ·{' '}
              {hardware.webgpuAvailable ? 'WebGPU API' : 'No WebGPU'}
            </dd>
            <dt className="text-[#9BA1AC]">Server & Gemini Key</dt>
            <dd className="text-[#F3F1EC] font-mono">
              {healthStatus?.ok ? 'Healthy' : 'Checking'} ·{' '}
              {healthStatus?.geminiConfigured ? 'Gemini Connected' : 'Local Fallback Only'}
            </dd>
          </dl>
        </div>

        <div className="border border-white/10 rounded-xl bg-[#11141B] p-6 space-y-4">
          <h2 className="font-display text-xl text-[#F3F1EC]">Recorded External Blockers</h2>
          <ul className="space-y-3 text-xs text-[#C7CCD6] leading-relaxed">
            {(unified7?.blockersSummary || []).map((b) => (
              <li key={b} className="pb-3 border-b border-white/[0.06] last:border-b-0 last:pb-0">
                {b}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {unified7 && (
        <div className="border border-white/10 rounded-xl bg-[#11141B] p-6 space-y-5">
          <div>
            <h2 className="font-display text-xl text-[#F3F1EC]">
              UNIFIED7 Engineering Agent Coordination ({unified7.agents.length} Agents)
            </h2>
            <p className="text-xs text-[#9BA1AC] mt-1">
              Strict read-only Trust Mesh boundaries: zero secret export, zero financial writes.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[#9BA1AC]">
                  <th className="py-2.5 pr-4 font-medium">Agent ID</th>
                  <th className="py-2.5 pr-4 font-medium">Role</th>
                  <th className="py-2.5 pr-4 font-medium">Access Boundary</th>
                  <th className="py-2.5 font-medium">Capabilities</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {unified7.agents.map((ag) => (
                  <tr key={ag.id}>
                    <td className="py-3 pr-4 font-mono text-[#D4A373] whitespace-nowrap">{ag.id}</td>
                    <td className="py-3 pr-4 text-[#F3F1EC]">{ag.role}</td>
                    <td className="py-3 pr-4 font-mono text-[#9BA1AC]">{ag.access}</td>
                    <td className="py-3 text-[#C7CCD6]">{ag.capabilities.join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <GitHubKnowledgeSection
        sessionId={sessionId}
        authStatus={githubAuth}
        knowledge={knowledge}
        memoryRevision={memoryRevision}
        onRefreshAuth={onRefreshGitHubAuth}
        onSyncKnowledge={onSyncKnowledge}
        onAskAvery={onAskAvery}
        onConnectWallets={onConnectWallets}
        connectingWallets={connectingWallets}
      />
    </div>
  );
};

export const ExecutionGateSection: React.FC<{
  intents: ExecutionIntentClient[];
  trustPolicy?: TrustPolicyClient | null;
  onProposeIntent: (payload: {
    action: ExecutionIntentClient['action'];
    fromAsset: string;
    toAsset: string;
    amount: number;
    recipientAddress?: string;
    maxSlippageBps: number;
    network: string;
  }) => Promise<void> | void;
  onAuthorizeIntent: (intentId: string, confirmationInput: string) => Promise<void> | void;
  onRejectIntent: (intentId: string) => Promise<void> | void;
  compact?: boolean;
}> = ({ intents, trustPolicy, onProposeIntent, onAuthorizeIntent, onRejectIntent, compact = false }) => {
  const [action, setAction] = useState<ExecutionIntentClient['action']>('send');
  const [amount, setAmount] = useState('250');
  const [fromAsset, setFromAsset] = useState('USDC');
  const [toAsset, setToAsset] = useState('USDC');
  const [recipientAddress, setRecipientAddress] = useState('');
  const [network, setNetwork] = useState('base');
  const [slippageBps, setSlippageBps] = useState('50');
  const [confirmInputs, setConfirmInputs] = useState<Record<string, string>>({});

  const verifyingIntents = intents.filter((i) => i.status === 'VERIFYING_TRUST');
  const pendingIntents = intents.filter((i) => i.status === 'PENDING_USER_APPROVAL');
  const resolvedIntents = intents
    .filter((i) => i.status !== 'PENDING_USER_APPROVAL' && i.status !== 'VERIFYING_TRUST')
    .slice(0, 5);

  return (
    <div className={compact ? 'space-y-2.5' : 'border border-white/10 rounded-xl bg-[#11141B] p-5 space-y-4'}>
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#F3F1EC]">
              Trust-Verified Execution Console (Send · Transfer · Swap · Onramp · Offramp · Wire · Invest)
            </h2>
            <p className="text-xs text-[#9BA1AC] mt-0.5">
              {trustPolicy?.mode === 'trust-mesh-auto'
                ? `Voice & Session Trust System ACTIVE (background auto-verify up to $${trustPolicy.maxPerTxUsd}/tx · $${trustPolicy.maxDailyUsd}/24h)`
                : 'Avery stages bounded non-custodial intents · explicit confirmation required unless Trust System auto-verify is active'}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#D4A373]">
            {verifyingIntents.length > 0
              ? `${verifyingIntents.length} verifying in background`
              : `${pendingIntents.length} pending sign-off`}
          </span>
        </div>
      )}

      {/* Background Verification Active Queue */}
      {verifyingIntents.length > 0 && (
        <div className="space-y-2">
          {verifyingIntents.map((ticket) => (
            <div
              key={ticket.id}
              className="rounded-lg bg-[#141C1B] border border-emerald-500/40 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="font-mono tabular-nums text-[#F3F1EC]">
                <span className="text-emerald-400 font-semibold mr-2">
                  {ticket.action.toUpperCase()}
                </span>
                {ticket.amount} {ticket.fromAsset}
                {ticket.recipientAddress ? ` → ${ticket.recipientAddress.slice(0, 8)}...` : ` → ${ticket.toAsset}`}
              </div>
              <span className="text-[11px] font-mono text-emerald-300">
                UNIFIED7 Trust System verifying in background...
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Pending Human Approval Queue (shown only when manual or escalated above Trust limits) */}
      {pendingIntents.length > 0 && (
        <div className="space-y-2">
          {pendingIntents.map((ticket) => {
            const draftVal = confirmInputs[ticket.id] ?? '';
            return (
              <div
                key={ticket.id}
                className="rounded-lg bg-[#141821] border border-[#D4A373]/40 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-mono tabular-nums text-[#F3F1EC]">
                    <span className="text-[#D4A373] font-semibold mr-2">
                      {ticket.action.toUpperCase()}
                    </span>
                    {ticket.amount} {ticket.fromAsset} → {ticket.toAsset}
                    {ticket.recipientAddress ? ` (${ticket.recipientAddress.slice(0, 8)}...${ticket.recipientAddress.slice(-4)})` : ''}
                  </div>
                  <div className="text-[11px] text-[#9BA1AC] font-mono tabular-nums">
                    {ticket.network} · max {ticket.maxSlippageBps} bps · {ticket.targetModule}
                  </div>
                </div>

                {ticket.trustVerification?.escalatedReason && (
                  <p className="text-[11px] text-amber-300">
                    Trust System escalated: {ticket.trustVerification.escalatedReason}
                  </p>
                )}

                <p className="text-[11px] text-[#C7CCD6]">
                  Type <span className="font-mono text-[#E8C59E] select-all">{ticket.challengeCode}</span> to confirm handoff (expires at {new Date(ticket.expiresAt).toLocaleTimeString()}).
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={draftVal}
                    onChange={(e) =>
                      setConfirmInputs((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                    }
                    placeholder={ticket.challengeCode}
                    className="flex-1 min-w-[180px] bg-[#0F1218] border border-white/15 rounded px-2.5 py-1.5 text-xs font-mono text-[#F3F1EC] placeholder:text-[#6E7582] focus:outline-none focus:border-[#D4A373]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmInputs((prev) => ({ ...prev, [ticket.id]: ticket.challengeCode }));
                    }}
                    className="px-2.5 py-1.5 text-[11px] bg-[#1E2430] border border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC] rounded whitespace-nowrap shrink-0"
                  >
                    Fill Check
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const val = (confirmInputs[ticket.id] || '').trim();
                      if (!val) return;
                      void onAuthorizeIntent(ticket.id, val);
                    }}
                    className="px-3 py-1.5 text-[11px] font-semibold bg-[#D4A373] text-[#0B0D11] rounded hover:bg-[#dfb387] whitespace-nowrap shrink-0"
                  >
                    Authorize & Dispatch
                  </button>
                  <button
                    type="button"
                    onClick={() => void onRejectIntent(ticket.id)}
                    className="px-2.5 py-1.5 text-[11px] text-rose-300 bg-[#181C25] border border-white/10 rounded hover:bg-rose-950/40 whitespace-nowrap shrink-0"
                  >
                    Reject
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Order Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const numAmount = Number(amount);
          const numSlip = Number(slippageBps);
          if (!Number.isFinite(numAmount) || numAmount <= 0) return;
          void onProposeIntent({
            action,
            fromAsset,
            toAsset,
            amount: numAmount,
            recipientAddress: recipientAddress.trim() || undefined,
            maxSlippageBps: Number.isFinite(numSlip) ? numSlip : 50,
            network,
          });
        }}
        className="space-y-2"
      >
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center">
          <select
            aria-label="Execution Action"
            value={action}
            onChange={(e) => {
              const nextAction = e.target.value as ExecutionIntentClient['action'];
              setAction(nextAction);
              if (nextAction === 'send' || nextAction === 'transfer') {
                setToAsset(fromAsset);
                setNetwork('base');
              } else if (nextAction === 'onramp') {
                setFromAsset('USD');
                setToAsset('USDC');
                setNetwork('ach');
              } else if (nextAction === 'offramp') {
                setFromAsset('USDC');
                setToAsset('USD');
                setNetwork('wise');
              } else if (nextAction === 'wire') {
                setFromAsset('USD');
                setToAsset('USD');
                setNetwork('fedwire');
              } else if (nextAction === 'invest') {
                setFromAsset('USDC');
                setToAsset('AAVE');
                setNetwork('base');
              } else if (nextAction === 'swap' || nextAction === 'trade' || nextAction === 'exchange') {
                if (fromAsset === toAsset) setToAsset(fromAsset === 'ETH' ? 'USDC' : 'ETH');
              }
            }}
            className="bg-[#11141B] border border-white/10 rounded px-2.5 py-1.5 text-xs text-[#F3F1EC]"
          >
            <option value="send">Send</option>
            <option value="transfer">Transfer</option>
            <option value="swap">Swap</option>
            <option value="trade">Trade</option>
            <option value="exchange">Exchange</option>
            <option value="onramp">Onramp</option>
            <option value="offramp">Offramp</option>
            <option value="wire">Wire Transfer</option>
            <option value="invest">Invest</option>
            <option value="rebalance">Rebalance</option>
            <option value="harvest">Harvest</option>
          </select>

          <input
            type="number"
            step="any"
            min="0.0001"
            aria-label="Order Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount"
            className="bg-[#11141B] border border-white/10 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#F3F1EC]"
          />

          <select
            aria-label="From Asset"
            value={fromAsset}
            onChange={(e) => {
              setFromAsset(e.target.value);
              if (action === 'send' || action === 'transfer') setToAsset(e.target.value);
            }}
            className="bg-[#11141B] border border-white/10 rounded px-2.5 py-1.5 text-xs font-mono text-[#F3F1EC]"
          >
            {['USDC', 'USDT', 'USD', 'EUR', 'GBP', 'ETH', 'WBTC', 'AAVE', 'SOL', 'ARB', 'DAI'].map(
              (sym) => (
                <option key={sym} value={sym}>
                  From {sym}
                </option>
              ),
            )}
          </select>

          <select
            aria-label="To Asset"
            value={toAsset}
            onChange={(e) => setToAsset(e.target.value)}
            className="bg-[#11141B] border border-white/10 rounded px-2.5 py-1.5 text-xs font-mono text-[#F3F1EC]"
          >
            {['ETH', 'USDC', 'USD', 'EUR', 'GBP', 'WBTC', 'AAVE', 'SOL', 'ARB', 'USDT', 'DAI'].map(
              (sym) => (
                <option key={sym} value={sym}>
                  To {sym}
                </option>
              ),
            )}
          </select>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Target Network or Settlement Rail"
              value={network}
              onChange={(e) => setNetwork(e.target.value)}
              className="flex-1 bg-[#11141B] border border-white/10 rounded px-2 py-1.5 text-xs text-[#F3F1EC]"
            >
              <option value="base">Base</option>
              <option value="ethereum">Ethereum</option>
              <option value="arbitrum">Arbitrum</option>
              <option value="optimism">Optimism</option>
              <option value="solana">Solana</option>
              <option value="wise">Wise Rail</option>
              <option value="ach">ACH Bank</option>
              <option value="fedwire">Fedwire</option>
              <option value="sepa">SEPA Wire</option>
              <option value="unified7-ledger">UNIFIED7</option>
            </select>
            <input
              type="number"
              min="5"
              max="150"
              aria-label="Max Slippage Bps"
              title="Max slippage bps (5-150)"
              value={slippageBps}
              onChange={(e) => setSlippageBps(e.target.value)}
              className="w-14 bg-[#11141B] border border-white/10 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-[#F3F1EC]"
            />
          </div>

          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium bg-[#231D15] border border-[#D4A373]/40 text-[#E8C59E] hover:border-[#D4A373] rounded transition-colors whitespace-nowrap"
          >
            {trustPolicy?.mode === 'trust-mesh-auto' ? 'Verify & Execute' : 'Stage Order'}
          </button>
        </div>

        {(action === 'send' || action === 'transfer') && (
          <input
            type="text"
            value={recipientAddress}
            onChange={(e) => setRecipientAddress(e.target.value)}
            placeholder="Recipient public wallet address (0x... EVM or Solana address)"
            className="w-full bg-[#11141B] border border-white/10 rounded px-2.5 py-1.5 text-xs font-mono text-[#F3F1EC] placeholder:text-[#6E7582]"
          />
        )}
      </form>

      {resolvedIntents.length > 0 && (
        <div className="divide-y divide-white/[0.06] border-t border-white/[0.08] pt-2">
          {resolvedIntents.map((item) => (
            <div
              key={item.id}
              className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
            >
              <span className="font-mono tabular-nums text-[#C7CCD6]">
                {item.action.toUpperCase()} {item.amount} {item.fromAsset}
                {item.recipientAddress
                  ? ` → ${item.recipientAddress.slice(0, 8)}...${item.recipientAddress.slice(-4)}`
                  : ` → ${item.toAsset}`}{' '}
                ({item.network})
              </span>
              <span
                className={
                  item.status === 'AUTHORIZED_HANDOFF'
                    ? 'text-emerald-400 font-mono tabular-nums'
                    : 'text-[#9BA1AC] font-mono tabular-nums'
                }
              >
                {item.status === 'AUTHORIZED_HANDOFF' && item.handoffReceipt
                  ? item.handoffReceipt.authorizedBy === 'unified7-trust-system-background'
                    ? `Trust Auto-Verified (${item.trustVerification?.checksPassed.length || 5} checks) → ${item.handoffReceipt.dispatchedTo} · ${item.handoffReceipt.verificationDigest}`
                    : `Dispatched to ${item.handoffReceipt.dispatchedTo} · ${item.handoffReceipt.verificationDigest}`
                  : item.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const LivePortfolioAndTrustSection: React.FC<{
  telemetry: LivePortfolioSnapshotClient | null;
  trustPolicy: TrustPolicyClient | null;
  rolling24hUsedUsd: number;
  connectingWallet?: boolean;
  onRefreshTelemetry: () => Promise<void> | void;
  onAddWallet: (address: string, label?: string) => Promise<void> | void;
  onRemoveWallet: (walletId: string) => Promise<void> | void;
  onConnectBrowserWallet: () => Promise<void> | void;
  onUpdateTrustPolicy: (payload: {
    mode?: 'manual-challenge' | 'trust-mesh-auto';
    maxPerTxUsd?: number;
    maxDailyUsd?: number;
  }) => Promise<void> | void;
  compact?: boolean;
}> = ({
  telemetry,
  trustPolicy,
  rolling24hUsedUsd,
  connectingWallet = false,
  onRefreshTelemetry,
  onAddWallet,
  onRemoveWallet,
  onConnectBrowserWallet,
  onUpdateTrustPolicy,
  compact = false,
}) => {
  const [walletDraft, setWalletDraft] = useState('');
  const [labelDraft, setLabelDraft] = useState('');
  const [perTxDraft, setPerTxDraft] = useState(String(trustPolicy?.maxPerTxUsd || 1000));
  const [dailyDraft, setDailyDraft] = useState(String(trustPolicy?.maxDailyUsd || 5000));

  useEffect(() => {
    if (trustPolicy?.maxPerTxUsd) setPerTxDraft(String(trustPolicy.maxPerTxUsd));
    if (trustPolicy?.maxDailyUsd) setDailyDraft(String(trustPolicy.maxDailyUsd));
  }, [trustPolicy?.maxPerTxUsd, trustPolicy?.maxDailyUsd]);

  const spotKeys = ['BTC', 'ETH', 'SOL', 'AAVE', 'USDC'];
  const spotList = spotKeys
    .map((k) => telemetry?.spotQuotes?.[k])
    .filter((q): q is NonNullable<typeof q> => Boolean(q));

  const activeTiles = telemetry?.tiles || [];
  const nonZeroOrPrimaryTiles = activeTiles.filter(
    (t) =>
      t.balance > 0 ||
      t.network === 'ethereum' ||
      t.network === 'base' ||
      t.network === 'bitcoin' ||
      t.network === 'solana' ||
      t.network === 'tron',
  );

  return (
    <div
      className={
        compact
          ? 'space-y-3'
          : 'border border-white/10 rounded-xl bg-[#11141B] p-5 space-y-5'
      }
    >
      {/* Trust System Background Verification Mandate */}
      <div className="rounded-lg bg-[#141821] border border-white/10 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck
                className={`w-4 h-4 ${
                  trustPolicy?.mode === 'trust-mesh-auto'
                    ? 'text-emerald-400'
                    : 'text-[#D4A373]'
                }`}
              />
              <span className="text-xs font-semibold text-[#F3F1EC]">
                UNIFIED7 Background Signing & Trust System
              </span>
            </div>
            <p className="text-[11px] text-[#9BA1AC] mt-0.5">
              When Voice & Session Trust Auto-Verify is active, Avery executes verified signings in the background with no challenge questions inside your caps.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              void onUpdateTrustPolicy({
                mode:
                  trustPolicy?.mode === 'trust-mesh-auto'
                    ? 'manual-challenge'
                    : 'trust-mesh-auto',
                maxPerTxUsd: Number(perTxDraft) || 1000,
                maxDailyUsd: Number(dailyDraft) || 5000,
              })
            }
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              trustPolicy?.mode === 'trust-mesh-auto'
                ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                : 'bg-[#231D15] border-[#D4A373]/50 text-[#E8C59E] hover:border-[#D4A373]'
            }`}
          >
            {trustPolicy?.mode === 'trust-mesh-auto'
              ? 'Voice Trust Auto-Sign: ACTIVE'
              : 'Activate Voice Trust Auto-Sign'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <label className="flex items-center gap-1.5 text-[#9BA1AC]">
            Max/Tx $
            <input
              type="number"
              min="10"
              max="25000"
              value={perTxDraft}
              onChange={(e) => setPerTxDraft(e.target.value)}
              className="w-20 bg-[#0F1218] border border-white/10 rounded px-2 py-1 font-mono tabular-nums text-[#F3F1EC]"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[#9BA1AC]">
            24h Cap $
            <input
              type="number"
              min="50"
              max="100000"
              value={dailyDraft}
              onChange={(e) => setDailyDraft(e.target.value)}
              className="w-24 bg-[#0F1218] border border-white/10 rounded px-2 py-1 font-mono tabular-nums text-[#F3F1EC]"
            />
          </label>
          <button
            type="button"
            onClick={() =>
              void onUpdateTrustPolicy({
                maxPerTxUsd: Number(perTxDraft) || 1000,
                maxDailyUsd: Number(dailyDraft) || 5000,
              })
            }
            className="px-2.5 py-1 bg-[#1E2430] border border-white/10 text-[#F3F1EC] rounded hover:bg-[#283040]"
          >
            Update Caps
          </button>
          <span className="font-mono tabular-nums text-[#C7CCD6] ml-auto">
            24h Used: ${rolling24hUsedUsd.toFixed(2)} / ${(trustPolicy?.maxDailyUsd || 5000).toFixed(0)}
          </span>
        </div>
      </div>

      {/* Live Spot Quotes & Balance Tiles */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className={compact ? 'text-xs font-semibold text-[#F3F1EC]' : 'text-sm font-semibold text-[#F3F1EC]'}>
              Live Balances & Tile Values
            </h3>
            <p className="text-[11px] font-mono tabular-nums text-[#9BA1AC]">
              {telemetry?.totalLiquidUsd !== null && telemetry?.totalLiquidUsd !== undefined
                ? `Public-Address RPC Observation: $${telemetry.totalLiquidUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (unverified spendability)`
                : 'No watch wallet linked yet — live spot prices active'}
              {telemetry?.updatedAt
                ? ` · Synced ${new Date(telemetry.updatedAt).toLocaleTimeString()}`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={connectingWallet}
              onClick={() => void onConnectBrowserWallet()}
              className="px-2.5 py-1 text-[11px] font-semibold bg-[#D4A373] text-[#0B0D11] rounded hover:bg-[#dfb387] disabled:opacity-50 whitespace-nowrap"
            >
              {connectingWallet ? 'Connecting...' : 'Connect Wallet & Assets'}
            </button>
            <button
              type="button"
              onClick={() => void onRefreshTelemetry()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#1A1E28] border border-white/10 text-[#F3F1EC] rounded hover:bg-[#232936] whitespace-nowrap"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
        </div>

        {/* Connected UNIFIED7 Trust Mesh Profile & Settlement Rails */}
        {telemetry?.unified7Profile && (
          <div className="rounded-lg bg-[#141C1B] border border-emerald-500/30 px-3 py-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="text-[#F3F1EC] font-medium">
                {telemetry.unified7Profile.owner} ·{' '}
                <span className="font-mono text-[#D4A373]">
                  {telemetry.unified7Profile.ensDomain}
                </span>{' '}
                ·{' '}
                <span className="font-mono text-[#E8C59E]">
                  {telemetry.unified7Profile.solDomain}
                </span>
              </div>
              <div className="font-mono text-emerald-300">
                {telemetry.unified7Profile.tier} · Gateway{' '}
                {telemetry.unified7Profile.gatewayStatus === 'online' ? 'Online' : 'Standby'}
              </div>
            </div>
            {telemetry.connectedRails && telemetry.connectedRails.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {telemetry.connectedRails.map((rail) => (
                  <div
                    key={rail.id}
                    className="rounded bg-[#0F1418] border border-white/10 px-2.5 py-1.5 text-[10px]"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono font-semibold text-[#D4A373]">{rail.badge}</span>
                      <span
                        className={`font-mono ${
                          rail.whitelisted ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {rail.statusLabel || (rail.whitelisted ? 'Registered' : 'Auth Pending')}
                      </span>
                    </div>
                    <div className="text-[#F3F1EC] truncate mt-0.5">{rail.network}</div>
                    <div className="text-[#9BA1AC] font-mono truncate">{rail.refShort}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Live Market Spot Tiles */}
        {spotList.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {spotList.map((q) => (
              <div
                key={q.symbol}
                className="rounded-lg bg-[#141821] border border-white/[0.08] px-3 py-2"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono font-semibold text-[#D4A373]">{q.symbol}</span>
                  {q.change24hPct !== null && (
                    <span
                      className={`font-mono tabular-nums ${
                        q.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {q.change24hPct >= 0 ? '+' : ''}
                      {q.change24hPct.toFixed(1)}%
                    </span>
                  )}
                </div>
                <div className="font-mono tabular-nums text-xs text-[#F3F1EC] mt-0.5">
                  ${q.priceUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Watch-Only Address Link Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const addr = walletDraft.trim();
            if (!addr) return;
            void onAddWallet(addr, labelDraft.trim() || undefined);
            setWalletDraft('');
            setLabelDraft('');
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={walletDraft}
            onChange={(e) => setWalletDraft(e.target.value)}
            placeholder="Watch public 0x EVM, bc1 Bitcoin, Solana, or T... TRON address..."
            className="flex-1 min-w-[210px] bg-[#141821] border border-white/10 rounded px-2.5 py-1.5 text-[11px] font-mono text-[#F3F1EC] placeholder:text-[#6E7582]"
          />
          <input
            type="text"
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            placeholder="Label (optional)"
            className="w-28 bg-[#141821] border border-white/10 rounded px-2.5 py-1.5 text-[11px] text-[#F3F1EC] placeholder:text-[#6E7582]"
          />
          <button
            type="submit"
            className="px-2.5 py-1.5 text-[11px] font-medium bg-[#1E2430] border border-white/10 text-[#F3F1EC] rounded hover:border-[#D4A373]/50 whitespace-nowrap"
          >
            Track Wallet
          </button>
        </form>

        {/* Tracked Wallet List + Balance Tiles */}
        {telemetry && telemetry.wallets.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {telemetry.wallets.map((w) => (
                <div
                  key={w.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#141821] border border-white/10 text-[11px] font-mono text-[#C7CCD6]"
                >
                  <span>
                    {w.label}: {w.address.slice(0, 6)}...{w.address.slice(-4)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove wallet ${w.address}`}
                    onClick={() => void onRemoveWallet(w.id)}
                    className="text-[#9BA1AC] hover:text-rose-300"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-40 overflow-y-auto">
              {nonZeroOrPrimaryTiles.map((tile) => (
                <div
                  key={tile.id}
                  className="rounded-lg bg-[#141821] border border-white/[0.08] px-3 py-2"
                >
                  <div className="text-[11px] text-[#9BA1AC] truncate">{tile.title}</div>
                  <div className="font-mono tabular-nums text-xs font-medium text-[#F3F1EC] mt-0.5">
                    {tile.balance} {tile.asset}
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-[#D4A373]">
                    {tile.usdValue !== null
                      ? `$${tile.usdValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : tile.status === 'rpc-unavailable'
                        ? 'RPC unavailable'
                        : 'Live'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const LearnedSkillsSection: React.FC<{
  skills: LearnedSkillRecord[];
  onTeachSkill: (payload: {
    name?: string;
    triggerPhrase: string;
    description: string;
  }) => Promise<void> | void;
  onRemoveSkill: (skillId: string) => Promise<void> | void;
  onRunSkill: (skill: LearnedSkillRecord) => Promise<void> | void;
  compact?: boolean;
}> = ({ skills, onTeachSkill, onRemoveSkill, onRunSkill, compact = false }) => {
  const [triggerPhrase, setTriggerPhrase] = useState('');
  const [description, setDescription] = useState('');

  return (
    <div
      className={
        compact
          ? 'border-t border-white/[0.08] pt-2.5 space-y-2'
          : 'border border-white/10 rounded-xl bg-[#11141B] p-5 space-y-4'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className={compact ? 'text-[11px] font-medium text-[#F3F1EC]' : 'text-sm font-semibold text-[#F3F1EC]'}>
            Learned Skills & Adaptive Workflows ({skills.length})
          </h3>
          {!compact && (
            <p className="text-xs text-[#9BA1AC] mt-0.5">
              Encrypted cross-session playbooks Avery learns from your voice, chat, and direct workflows.
            </p>
          )}
        </div>
        <span className="text-[11px] font-mono text-[#9BA1AC]">
          Continuous self-expansion
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trig = triggerPhrase.trim();
          const desc = description.trim();
          if (!trig || !desc) return;
          void onTeachSkill({ name: trig, triggerPhrase: trig, description: desc });
          setTriggerPhrase('');
          setDescription('');
        }}
        className={compact ? 'grid grid-cols-1 sm:grid-cols-5 gap-1.5' : 'grid grid-cols-1 sm:grid-cols-6 gap-2'}
      >
        <input
          type="text"
          value={triggerPhrase}
          onChange={(e) => setTriggerPhrase(e.target.value)}
          placeholder='Trigger (e.g. "morning brief")'
          className={
            compact
              ? 'sm:col-span-2 bg-[#11141B] border border-white/10 rounded px-2.5 py-1.5 text-[11px] text-[#F3F1EC] placeholder:text-[#6E7582]'
              : 'sm:col-span-2 bg-[#181C25] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-[#F3F1EC] placeholder:text-[#6E7582]'
          }
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Action or studio controls (e.g. switch to full body and open trade tray)"
          className={
            compact
              ? 'sm:col-span-2 bg-[#11141B] border border-white/10 rounded px-2.5 py-1.5 text-[11px] text-[#F3F1EC] placeholder:text-[#6E7582]'
              : 'sm:col-span-3 bg-[#181C25] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-[#F3F1EC] placeholder:text-[#6E7582]'
          }
        />
        <button
          type="submit"
          className={
            compact
              ? 'px-2.5 py-1.5 text-[11px] font-medium bg-[#D4A373] text-[#0B0D11] rounded hover:bg-[#dfb387] whitespace-nowrap'
              : 'px-3 py-1.5 text-xs font-medium bg-[#D4A373] text-[#0B0D11] rounded-lg hover:bg-[#dfb387] whitespace-nowrap'
          }
        >
          Teach Avery
        </button>
      </form>

      {skills.length === 0 ? (
        <p className="text-[11px] text-[#9BA1AC]">
          Say “whenever I say briefing mode, switch to 3D rig and open trade tray” or teach a workflow above.
        </p>
      ) : (
        <div className={compact ? 'space-y-1.5 max-h-36 overflow-y-auto' : 'divide-y divide-white/[0.06] max-h-56 overflow-y-auto'}>
          {skills.map((skill) => (
            <div
              key={skill.id}
              className={
                compact
                  ? 'flex items-center justify-between gap-2 rounded bg-[#11141B] border border-white/[0.06] px-2.5 py-1.5 text-[11px]'
                  : 'py-2.5 flex items-center justify-between gap-3 text-xs'
              }
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-[#F3F1EC] truncate">{skill.name}</span>
                  <span className="font-mono text-[11px] text-[#D4A373]">
                    “{skill.triggerPhrase}”
                  </span>
                  <span className="font-mono tabular-nums text-[10px] text-[#9BA1AC]">
                    {skill.usageCount}× · {Math.round(skill.confidence * 100)}%
                  </span>
                </div>
                <p className="text-[#9BA1AC] truncate">{skill.description}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void onRunSkill(skill)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-[#1E2430] border border-white/10 text-[#E8C59E] hover:border-[#D4A373]/50 rounded whitespace-nowrap"
                >
                  <Play className="w-3 h-3" />
                  Run
                </button>
                <button
                  type="button"
                  aria-label={`Remove skill ${skill.name}`}
                  onClick={() => void onRemoveSkill(skill.id)}
                  className="p-1 text-[#9BA1AC] hover:text-rose-300 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const Unified7Workspace: React.FC<{
  unified7: Unified7Info | null;
  memoryTurns: MemoryTurnClient[];
  memoryFacts: MemoryFactClient[];
  learnedSkills: LearnedSkillRecord[];
  intents: ExecutionIntentClient[];
  telemetry: LivePortfolioSnapshotClient | null;
  trustPolicy: TrustPolicyClient | null;
  rolling24hUsedUsd: number;
  rollingSummary: string;
  sessionId: string;
  encryptionMode: string;
  onSessionChange: (id: string) => void;
  onClearMemory: () => void;
  onPinFact: (text: string, category: string) => void;
  onRemoveFact: (factId: string) => void;
  onTeachSkill: (payload: {
    name?: string;
    triggerPhrase: string;
    description: string;
  }) => Promise<void> | void;
  onRemoveSkill: (skillId: string) => Promise<void> | void;
  onRunSkill: (skill: LearnedSkillRecord) => Promise<void> | void;
  onAskAgent: (prompt: string) => void;
  onProposeIntent: (payload: {
    action: ExecutionIntentClient['action'];
    fromAsset: string;
    toAsset: string;
    amount: number;
    recipientAddress?: string;
    maxSlippageBps: number;
    network: string;
  }) => Promise<void> | void;
  onAuthorizeIntent: (intentId: string, confirmationInput: string) => Promise<void> | void;
  onRejectIntent: (intentId: string) => Promise<void> | void;
  onRefreshTelemetry: () => Promise<void> | void;
  onAddWallet: (address: string, label?: string) => Promise<void> | void;
  onRemoveWallet: (walletId: string) => Promise<void> | void;
  onConnectBrowserWallet: () => Promise<void> | void;
  onUpdateTrustPolicy: (payload: {
    mode?: 'manual-challenge' | 'trust-mesh-auto';
    maxPerTxUsd?: number;
    maxDailyUsd?: number;
  }) => Promise<void> | void;
  githubAuth: GitHubAuthStatusClient | null;
  knowledge: KnowledgeMemoryClient | null;
  memoryRevision: number;
  connectingWallets?: boolean;
  onRefreshGitHubAuth: () => Promise<void>;
  onSyncKnowledge: (repo?: string) => Promise<void>;
}> = ({
  unified7,
  memoryTurns,
  memoryFacts,
  learnedSkills,
  intents,
  telemetry,
  trustPolicy,
  rolling24hUsedUsd,
  rollingSummary,
  sessionId,
  encryptionMode,
  onSessionChange,
  onClearMemory,
  onPinFact,
  onRemoveFact,
  onTeachSkill,
  onRemoveSkill,
  onRunSkill,
  onAskAgent,
  onProposeIntent,
  onAuthorizeIntent,
  onRejectIntent,
  onRefreshTelemetry,
  onAddWallet,
  onRemoveWallet,
  onConnectBrowserWallet,
  onUpdateTrustPolicy,
  githubAuth,
  knowledge,
  memoryRevision,
  connectingWallets = false,
  onRefreshGitHubAuth,
  onSyncKnowledge,
}) => {
  const [draftSession, setDraftSession] = useState(sessionId);
  const [factDraft, setFactDraft] = useState('');
  const [factCategory, setFactCategory] = useState('preference');

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-6 pb-64 lg:pb-10 lg:pr-[310px]">
      <div className="border-b border-white/10 pb-5">
        <p className="text-xs text-[#D4A373] mb-1.5">
          Floating Assistant Mode · UNIFIED7 Control Surface
        </p>
        <h1 className="font-display text-3xl text-[#F3F1EC]">
          Live Portfolio, GitHub Memory & Workspace
        </h1>
      </div>

      <GitHubKnowledgeSection
        sessionId={sessionId}
        authStatus={githubAuth}
        knowledge={knowledge}
        memoryRevision={memoryRevision}
        onRefreshAuth={onRefreshGitHubAuth}
        onSyncKnowledge={onSyncKnowledge}
        onAskAvery={onAskAgent}
        onConnectWallets={onConnectBrowserWallet}
        connectingWallets={connectingWallets}
      />

      <LivePortfolioAndTrustSection
        telemetry={telemetry}
        trustPolicy={trustPolicy}
        rolling24hUsedUsd={rolling24hUsedUsd}
        connectingWallet={connectingWallets}
        onRefreshTelemetry={onRefreshTelemetry}
        onAddWallet={onAddWallet}
        onRemoveWallet={onRemoveWallet}
        onConnectBrowserWallet={onConnectBrowserWallet}
        onUpdateTrustPolicy={onUpdateTrustPolicy}
      />

      <ExecutionGateSection
        intents={intents}
        trustPolicy={trustPolicy}
        onProposeIntent={onProposeIntent}
        onAuthorizeIntent={onAuthorizeIntent}
        onRejectIntent={onRejectIntent}
      />

      <LearnedSkillsSection
        skills={learnedSkills}
        onTeachSkill={onTeachSkill}
        onRemoveSkill={onRemoveSkill}
        onRunSkill={onRunSkill}
      />

      <div className="border border-white/10 rounded-xl bg-[#11141B] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#F3F1EC]">
              Cross-Device Encrypted Memory Partition
            </h2>
            <p className="text-xs text-[#9BA1AC] mt-0.5 font-mono">
              {encryptionMode} · {memoryTurns.length} turns · {memoryFacts.length} long-term facts
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={draftSession}
              onChange={(e) => setDraftSession(e.target.value)}
              placeholder="Session sync ID"
              className="bg-[#181C25] border border-white/10 rounded-lg px-3 py-1.5 text-xs font-mono text-[#F3F1EC] w-44"
            />
            <button
              type="button"
              onClick={() => onSessionChange(draftSession)}
              className="px-3 py-1.5 text-xs font-medium bg-[#222733] text-[#F3F1EC] rounded-lg hover:bg-[#2d3342] transition-colors whitespace-nowrap"
            >
              Switch Sync ID
            </button>
            <button
              type="button"
              onClick={onClearMemory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 bg-[#181C25] border border-white/10 rounded-lg hover:bg-rose-950/40 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>

        {rollingSummary && (
          <div className="rounded-lg bg-[#161A23] border border-white/[0.08] p-3.5 space-y-1">
            <div className="text-[11px] font-mono text-[#D4A373]">Rolling Session Continuity</div>
            <p className="text-xs text-[#C7CCD6] leading-relaxed">{rollingSummary}</p>
          </div>
        )}

        <div className="space-y-3 border-t border-white/[0.08] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#F3F1EC]">
              Long-Term Encrypted Memory Facts
            </h3>
            <span className="text-[11px] text-[#9BA1AC]">
              Auto-extracted from conversation & inspectable across restarts
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = factDraft.trim();
              if (!clean) return;
              onPinFact(clean, factCategory);
              setFactDraft('');
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <select
              aria-label="Memory Fact Category"
              value={factCategory}
              onChange={(e) => setFactCategory(e.target.value)}
              className="bg-[#181C25] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-[#F3F1EC]"
            >
              <option value="identity">identity</option>
              <option value="preference">preference</option>
              <option value="decision">decision</option>
              <option value="unified7">unified7</option>
              <option value="context">context</option>
            </select>
            <input
              type="text"
              value={factDraft}
              onChange={(e) => setFactDraft(e.target.value)}
              placeholder="Pin a preference, decision, or UNIFIED7 rule for Avery to remember..."
              className="flex-1 min-w-[220px] bg-[#181C25] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-[#F3F1EC] placeholder:text-[#6E7582]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium bg-[#D4A373] text-[#0B0D11] rounded-lg hover:bg-[#dfb387] transition-colors whitespace-nowrap"
            >
              Remember Fact
            </button>
          </form>

          {memoryFacts.length === 0 ? (
            <p className="text-xs text-[#9BA1AC]">
              No pinned or extracted facts saved in this partition yet.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-48 overflow-y-auto">
              {memoryFacts.map((fact) => (
                <div
                  key={fact.id}
                  className="py-2 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <span className="font-mono text-[11px] text-[#D4A373] mr-2">
                      {fact.category}
                    </span>
                    <span className="text-[#E4E7EE]">{fact.text}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove memory fact ${fact.id}`}
                    onClick={() => onRemoveFact(fact.id)}
                    className="p-1 text-[#9BA1AC] hover:text-rose-300 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-white/[0.08] pt-4">
          {memoryTurns.length === 0 ? (
            <p className="text-xs text-[#9BA1AC] py-2">
              No encrypted conversation turns recorded in this partition yet. Speak or message Avery to start.
            </p>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto">
              {memoryTurns.slice(-14).map((turn) => (
                <div key={turn.id} className="text-xs border-b border-white/[0.06] pb-2.5">
                  <div className="flex items-center justify-between text-[#9BA1AC] mb-1">
                    <span className="font-medium text-[#F3F1EC]">
                      {turn.role === 'user' ? 'Principal' : 'Avery'}
                    </span>
                    <span className="font-mono tabular-nums">
                      {turn.source} · {new Date(turn.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-[#D5D9E0] leading-relaxed">{turn.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="border border-white/10 rounded-xl bg-[#11141B] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#F3F1EC]">
              UNIFIED7 Read-Only Compounding Strategy Plays
            </h2>
            <p className="text-xs text-[#9BA1AC] mt-0.5">
              Advisory analysis across authorized yield modules · signingAllowed: false · zero key exposure
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {UNIFIED7_COMPOUNDING_PLAYS.map((play) => (
            <button
              key={play.id}
              type="button"
              onClick={() => onAskAgent(play.prompt)}
              className="text-left p-3.5 rounded-lg bg-[#161A23] border border-white/[0.08] hover:border-[#D4A373]/50 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-[#D4A373]">{play.module}</span>
                <span className="text-[11px] text-[#9BA1AC]">{play.label}</span>
              </div>
              <div className="text-xs text-[#C7CCD6] mt-1">{play.focus}</div>
            </button>
          ))}
        </div>
      </div>

      {unified7 && (
        <div className="border border-white/10 rounded-xl bg-[#11141B] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#F3F1EC]">
            Quick Coordinate with UNIFIED7 Engineering Agents
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {unified7.agents.map((ag) => (
              <button
                key={ag.id}
                type="button"
                onClick={() =>
                  onAskAgent(
                    `Coordinate with ${ag.id} (${ag.role}) and summarize read-only checks we can run safely without touching financial keys.`,
                  )
                }
                className="text-left p-3.5 rounded-lg bg-[#161A23] border border-white/[0.08] hover:border-[#D4A373]/50 transition-colors"
              >
                <div className="font-mono text-xs text-[#D4A373]">{ag.id}</div>
                <div className="text-xs text-[#C7CCD6] mt-1">{ag.role}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
