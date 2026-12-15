import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Layers,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  Send,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AveryBroadcastPortrait } from './components/AveryBroadcastPortrait';
import { AveryStage3D } from './components/AveryStage3D';
import {
  GitHubKnowledgeSection,
  type GitHubAuthStatusClient,
  type KnowledgeMemoryClient,
} from './components/GitHubKnowledgeSection';
import {
  ArchitectureView,
  CapabilitiesView,
  ExecutionGateSection,
  LearnedSkillsSection,
  LivePortfolioAndTrustSection,
  ReadinessView,
  Unified7Workspace,
  type ExecutionIntentClient,
  type LivePortfolioSnapshotClient,
  type MemoryFactClient,
  type MemoryTurnClient,
  type SbomComponent,
  type TrustPolicyClient,
  type Unified7Info,
  type UpgradeArtifact,
} from './components/WorkspaceViews';
import {
  dispatchUnified7AppCommand,
  parseDeterministicAppCommands,
  type AppControlCommand,
  type LearnedSkillRecord,
} from './lib/avery-app-operator';
import { detectClientHardware, type RenderTier } from './lib/avery-hardware';
import type { AvatarExpression, SpectralBands } from './lib/avery-lipsync';
import { buildLocalOfflineReply } from './lib/avery-offline-brain';
import { studioFetch as fetch, volatileMemory as localStorage } from './lib/public-studio';
import type { AveryStageController, CameraFraming } from './lib/avery-rig-engine';
import {
  dispatchUnified7ExecutionHandoff,
  parseClientExecutionRequest,
  routeUnified7NavigationIntent,
  UNIFIED7_COMPOUNDING_PLAYS,
} from './lib/avery-unified7-bridge';
import { AveryLiveSessionClient } from './lib/avery-live-client';
import { AveryVoiceDuplex } from './lib/avery-voice-duplex';

type NavTab = 'stage' | 'capabilities' | 'architecture' | 'readiness';

const inFinanceApp = import.meta.env.BASE_URL === '/avery/';
const LOCAL_MEMORY_KEY = 'unified7_avery_encrypted_mirror_v1';
const LOCAL_FACTS_KEY = 'unified7_avery_facts_mirror_v1';
const LOCAL_SKILLS_KEY = 'unified7_avery_skills_mirror_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('stage');
  const [floatingMode, setFloatingMode] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [compoundingTrayOpen, setCompoundingTrayOpen] = useState(false);
  const [trayTab, setTrayTab] = useState<'execution' | 'compounding' | 'tiles' | 'github'>('compounding');
  const [trayInsightDraft, setTrayInsightDraft] = useState('');
  const [intents, setIntents] = useState<ExecutionIntentClient[]>([]);
  const [telemetry, setTelemetry] = useState<LivePortfolioSnapshotClient | null>(null);
  const [connectingWallets, setConnectingWallets] = useState(false);
  const [trustPolicy, setTrustPolicy] = useState<TrustPolicyClient | null>(null);
  const [rolling24hUsedUsd, setRolling24hUsedUsd] = useState(0);
  const [githubAuth, setGithubAuth] = useState<GitHubAuthStatusClient | null>(null);
  const [knowledge, setKnowledge] = useState<KnowledgeMemoryClient | null>(null);
  const [memoryRevision, setMemoryRevision] = useState(0);

  const [tierOverride, setTierOverride] = useState<RenderTier | 'auto'>('auto');
  const hardware = useMemo(() => detectClientHardware(tierOverride), [tierOverride]);

  const [avatarMode, setAvatarMode] = useState<AvatarExpression>('idle');
  const [visualMode, setVisualMode] = useState<'broadcast' | '3d'>('broadcast');
  const [framing, setFraming] = useState<CameraFraming>('portrait');
  const [audioLevel, setAudioLevel] = useState(0);
  const [activeWord, setActiveWord] = useState('');
  const [spectral, setSpectral] = useState<SpectralBands | undefined>(undefined);
  const [customModelLabel, setCustomModelLabel] = useState<string | null>(null);

  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [audioOutputBlocked, setAudioOutputBlocked] = useState(false);
  const [voiceSource, setVoiceSource] = useState<'gemini-tts' | 'browser-neural'>('gemini-tts');
  const [micActive, setMicActive] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [inputText, setInputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [screenActive, setScreenActive] = useState(false);

  const [sessionId, setSessionId] = useState('principal-studio-1');
  const [encryptionMode, setEncryptionMode] = useState('Temporary · this page only');
  const [memoryTurns, setMemoryTurns] = useState<MemoryTurnClient[]>([]);
  const [memoryFacts, setMemoryFacts] = useState<MemoryFactClient[]>([]);
  const [learnedSkills, setLearnedSkills] = useState<LearnedSkillRecord[]>([]);
  const [rollingSummary, setRollingSummary] = useState('');

  const [unified7, setUnified7] = useState<Unified7Info | null>(null);
  const [artifacts, setArtifacts] = useState<UpgradeArtifact[]>([]);
  const [sbom, setSbom] = useState<SbomComponent[]>([]);
  const [healthStatus, setHealthStatus] = useState<{
    ok: boolean;
    geminiConfigured: boolean;
    uptimeSeconds?: number;
  } | null>(null);

  const [liveCallActive, setLiveCallActive] = useState(false);
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveAveryDraft, setLiveAveryDraft] = useState('');

  const stageControllerRef = useRef<AveryStageController | null>(null);
  const voiceRef = useRef<AveryVoiceDuplex | null>(null);
  const liveClientRef = useRef<AveryLiveSessionClient | null>(null);
  const liveCallRef = useRef(false);
  const micActiveRef = useRef(false);
  const micConnectingRef = useRef(false);
  const userMutedMicRef = useRef(false);
  const startLiveDuplexRef = useRef<
    ((options?: { autoGreet?: boolean; silentOnDeny?: boolean }) => Promise<void>) | null
  >(null);
  const liveUserRef = useRef('');
  const liveAveryRef = useRef('');
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const learnedSkillsRef = useRef<LearnedSkillRecord[]>([]);
  const cameraActiveRef = useRef(false);
  const screenActiveRef = useRef(false);
  const dispatchedIntentIdsRef = useRef<Set<string>>(new Set());
  const prevVerifyingIdsRef = useRef<Set<string>>(new Set());
  const sendPromptRef = useRef<((rawText: string) => Promise<void>) | null>(null);
  const voiceOutputEnabledRef = useRef(true);

  useEffect(() => {
    voiceOutputEnabledRef.current = voiceOutputEnabled;
    liveClientRef.current?.setMuted(!voiceOutputEnabled);
  }, [voiceOutputEnabled]);

  useEffect(() => {
    learnedSkillsRef.current = learnedSkills;
  }, [learnedSkills]);

  useEffect(() => {
    cameraActiveRef.current = cameraActive;
  }, [cameraActive]);

  useEffect(() => {
    screenActiveRef.current = screenActive;
  }, [screenActive]);

  useEffect(() => {
    voiceRef.current = new AveryVoiceDuplex();
    liveClientRef.current = new AveryLiveSessionClient();
    return () => {
      voiceRef.current?.dispose();
      liveClientRef.current?.disconnect();
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const loadMetadata = useCallback(async () => {
    try {
      const [hRes, uRes, aRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/avery/unified7'),
        fetch('/api/avery/artifacts'),
      ]);
      if (hRes.ok) {
        const h = await hRes.json();
        setHealthStatus(h);
      }
      if (uRes.ok) {
        const u = await uRes.json();
        if (u.ok) setUnified7(u.data);
      }
      if (aRes.ok) {
        const a = await aRes.json();
        if (a.ok && Array.isArray(a.artifacts)) {
          setArtifacts(a.artifacts);
          const sbomItem = a.artifacts.find((item: UpgradeArtifact) =>
            item.path.endsWith('sbom-licenses.json'),
          );
          if (sbomItem?.content) {
            try {
              const parsed = JSON.parse(sbomItem.content);
              if (Array.isArray(parsed.components)) setSbom(parsed.components);
            } catch {
              // ignore parse error
            }
          }
        }
      }
    } catch {
      // Offline mode preserves last state
    }
  }, []);

  const loadMemory = useCallback(async (sid: string) => {
    if (inFinanceApp) return; // Never restore the shared Studio mirror into a signed-in session.
    try {
      const res = await fetch(`/api/avery/memory?sessionId=${encodeURIComponent(sid)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.snapshot) {
          const turns = Array.isArray(data.snapshot.turns) ? data.snapshot.turns : [];
          const facts = Array.isArray(data.snapshot.facts) ? data.snapshot.facts : [];
          const skills = Array.isArray(data.snapshot.learnedSkills)
            ? (data.snapshot.learnedSkills as LearnedSkillRecord[])
            : [];
          setMemoryTurns(turns);
          setMemoryFacts(facts);
          setLearnedSkills(skills);
          setRollingSummary(typeof data.snapshot.rollingSummary === 'string' ? data.snapshot.rollingSummary : '');
          setEncryptionMode(data.snapshot.encryptionMode || 'aes-256-gcm');
          if (typeof data.snapshot.revision === 'number') {
            setMemoryRevision(data.snapshot.revision);
          }
          if (data.snapshot.knowledge) {
            setKnowledge(data.snapshot.knowledge as KnowledgeMemoryClient);
          }
          if (!inFinanceApp) localStorage.setItem(LOCAL_MEMORY_KEY, JSON.stringify(turns));
          localStorage.setItem(LOCAL_FACTS_KEY, JSON.stringify(facts));
          localStorage.setItem(LOCAL_SKILLS_KEY, JSON.stringify(skills));
          return;
        }
      }
    } catch {
      // Fallback to localStorage mirror
    }
    try {
      const cached = localStorage.getItem(LOCAL_MEMORY_KEY);
      if (cached) setMemoryTurns(JSON.parse(cached));
      const cachedFacts = localStorage.getItem(LOCAL_FACTS_KEY);
      if (cachedFacts) setMemoryFacts(JSON.parse(cachedFacts));
      const cachedSkills = localStorage.getItem(LOCAL_SKILLS_KEY);
      if (cachedSkills) setLearnedSkills(JSON.parse(cachedSkills));
    } catch {
      setMemoryTurns([]);
      setMemoryFacts([]);
      setLearnedSkills([]);
    }
  }, []);

  const dispatchAuthorizedTicketOnce = useCallback((ticket: ExecutionIntentClient) => {
    if (
      ticket.status !== 'AUTHORIZED_HANDOFF' ||
      !ticket.handoffReceipt ||
      dispatchedIntentIdsRef.current.has(ticket.id)
    ) {
      return false;
    }
    dispatchedIntentIdsRef.current.add(ticket.id);
    dispatchUnified7ExecutionHandoff({
      intentId: ticket.id,
      action: ticket.action,
      fromAsset: ticket.fromAsset,
      toAsset: ticket.toAsset,
      amount: ticket.amount,
      recipientAddress: ticket.recipientAddress,
      maxSlippageBps: ticket.maxSlippageBps,
      network: ticket.network,
      targetModule: ticket.targetModule,
      verificationDigest: ticket.handoffReceipt.verificationDigest,
      verifiedAt: ticket.handoffReceipt.verifiedAt,
    });
    return true;
  }, []);

  const loadIntents = useCallback(
    async (sid: string) => {
      try {
        const res = await fetch(`/api/avery/intents?sessionId=${encodeURIComponent(sid)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.ok && Array.isArray(data.intents)) {
            const list = data.intents as ExecutionIntentClient[];
            for (const t of list) {
              if (
                t.status === 'AUTHORIZED_HANDOFF' &&
                prevVerifyingIdsRef.current.has(t.id)
              ) {
                if (dispatchAuthorizedTicketOnce(t)) {
                  setNotice(
                    `Trust System verified in background: ${t.action.toUpperCase()} ${t.amount} ${t.fromAsset} dispatched to ${t.targetModule}.`,
                  );
                }
              }
            }
            prevVerifyingIdsRef.current = new Set(
              list.filter((t) => t.status === 'VERIFYING_TRUST').map((t) => t.id),
            );
            setIntents(list);
          }
          if (data.trustPolicy) setTrustPolicy(data.trustPolicy as TrustPolicyClient);
          if (typeof data.rolling24hUsedUsd === 'number') {
            setRolling24hUsedUsd(data.rolling24hUsedUsd);
          }
        }
      } catch {
        // ignore network outage
      }
    },
    [dispatchAuthorizedTicketOnce],
  );

  const loadTelemetry = useCallback(async (sid: string) => {
    try {
      const res = await fetch(`/api/avery/telemetry?sessionId=${encodeURIComponent(sid)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.snapshot) {
          setTelemetry(data.snapshot as LivePortfolioSnapshotClient);
        }
      }
    } catch {
      // ignore offline telemetry failure
    }
  }, []);

  const loadTrustPolicy = useCallback(async (sid: string) => {
    try {
      const res = await fetch(`/api/avery/trust-policy?sessionId=${encodeURIComponent(sid)}`);
      if (res.ok) {
        const data = await res.json();
        const nextPolicy = (data.trustPolicy || data.policy) as TrustPolicyClient | undefined;
        if (data.ok && nextPolicy) {
          setTrustPolicy(nextPolicy);
          if (typeof data.rolling24hUsedUsd === 'number') {
            setRolling24hUsedUsd(data.rolling24hUsedUsd);
          }
        }
      }
    } catch {
      // ignore offline policy failure
    }
  }, []);

  const loadGitHubAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        if (data.ok) {
          setGithubAuth({
            configured: Boolean(data.configured),
            connected: Boolean(data.connected),
            user: data.user ?? null,
            scope: data.scope ?? null,
            redirectUri: typeof data.redirectUri === 'string' ? data.redirectUri : '',
          });
        }
      }
    } catch {
      // ignore offline auth check failure
    }
  }, []);

  const loadKnowledge = useCallback(async (sid: string) => {
    try {
      const res = await fetch(
        `/api/avery/github/knowledge?sessionId=${encodeURIComponent(sid)}`,
        { credentials: 'include' },
      );
      if (res.ok) {
        const data = await res.json();
        if (data.ok) {
          if (data.knowledge) setKnowledge(data.knowledge as KnowledgeMemoryClient);
          if (typeof data.memoryRevision === 'number') setMemoryRevision(data.memoryRevision);
        }
      }
    } catch {
      // ignore offline knowledge check
    }
  }, []);

  const handleSyncKnowledge = useCallback(
    async (repo?: string) => {
      try {
        const res = await fetch('/api/avery/github/sync', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, repo }),
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          if (data.knowledge) setKnowledge(data.knowledge as KnowledgeMemoryClient);
          if (typeof data.memoryRevision === 'number') setMemoryRevision(data.memoryRevision);
          setNotice(
            `Synced ${data.knowledge?.repoFullName || 'GitHub'} & ${data.knowledge?.appFilePaths?.length || 0} app files into encrypted memory.`,
          );
        } else {
          setNotice(`GitHub sync warning: ${data.error || 'Unable to sync repository.'}`);
        }
      } catch {
        setNotice('Unable to reach GitHub sync service right now.');
      }
    },
    [sessionId],
  );

  useEffect(() => {
    loadMetadata();
    void loadGitHubAuth();
  }, [loadMetadata, loadGitHubAuth]);

  useEffect(() => {
    dispatchedIntentIdsRef.current.clear();
    prevVerifyingIdsRef.current.clear();
    loadMemory(sessionId);
    loadIntents(sessionId);
    loadTelemetry(sessionId);
    loadTrustPolicy(sessionId);
    void loadKnowledge(sessionId);
  }, [sessionId, loadMemory, loadIntents, loadTelemetry, loadTrustPolicy, loadKnowledge]);

  // Keep spot quotes, balance tiles, and real-time GitHub/app knowledge refreshed
  useEffect(() => {
    const id = window.setInterval(() => {
      void loadTelemetry(sessionId);
      void loadKnowledge(sessionId);
    }, 20000);
    return () => clearInterval(id);
  }, [sessionId, loadTelemetry, loadKnowledge]);

  // Poll rapidly while any intent is undergoing background Trust System verification (REST/offline fallback)
  const hasVerifyingIntent = intents.some((i) => i.status === 'VERIFYING_TRUST');
  useEffect(() => {
    if (!hasVerifyingIntent) return;
    const id = window.setInterval(() => {
      void loadIntents(sessionId);
      void loadMemory(sessionId);
    }, 320);
    return () => clearInterval(id);
  }, [hasVerifyingIntent, sessionId, loadIntents, loadMemory]);

  const captureActiveVisualFrame = (): string | undefined => {
    const video = screenActive
      ? screenVideoRef.current
      : cameraActive
        ? cameraVideoRef.current
        : null;
    if (!video || video.readyState < 2) return undefined;
    const canvas = document.createElement('canvas');
    const maxW = 768;
    const ratio = Math.min(1, maxW / Math.max(1, video.videoWidth));
    canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
    canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.78);
  };

  const unlockAllAudio = useCallback(() => {
    voiceRef.current?.unlockAudio();
    liveClientRef.current?.resumeAudio();
    liveClientRef.current?.setMuted(!voiceOutputEnabledRef.current);
    setAudioOutputBlocked(false);
  }, []);

  const speakReply = useCallback(
    async (text: string) => {
      if (!voiceOutputEnabled || !voiceRef.current) {
        setAvatarMode(micActive ? 'listening' : 'idle');
        return;
      }
      await voiceRef.current.speak(text, {
        onStart: () => setAvatarMode('speaking'),
        onAudioLevel: (lvl, word, bands) => {
          setAudioLevel(lvl);
          setActiveWord(word);
          setSpectral(bands);
        },
        onSourceChange: (src) => setVoiceSource(src),
        onAudioBlocked: (blocked) => setAudioOutputBlocked(blocked),
        onEnd: () => {
          setAudioLevel(0);
          setActiveWord('');
          setSpectral(undefined);
          setAvatarMode(micActive ? 'listening' : 'idle');
        },
      });
    },
    [voiceOutputEnabled, micActive],
  );

  const setCameraDesired = useCallback(async (desired: boolean) => {
    if (desired === cameraActiveRef.current) return;
    if (!desired) {
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
      setCameraActive(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      cameraStreamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          cameraVideoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setNotice('Camera permission declined or unavailable in this browser.');
    }
  }, []);

  const setScreenDesired = useCallback(async (desired: boolean) => {
    if (desired === screenActiveRef.current) return;
    if (!desired) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenActive(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      screenStreamRef.current = stream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        screenStreamRef.current = null;
        setScreenActive(false);
      });
      setScreenActive(true);
      requestAnimationFrame(() => {
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = stream;
          screenVideoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setNotice('Screen share cancelled or unsupported in this preview frame.');
    }
  }, []);

  const stopLiveDuplex = useCallback((explicitUserStop: boolean) => {
    if (explicitUserStop) userMutedMicRef.current = true;
    liveClientRef.current?.disconnect();
    voiceRef.current?.stopListening();
    liveCallRef.current = false;
    micActiveRef.current = false;
    micConnectingRef.current = false;
    setLiveCallActive(false);
    setMicActive(false);
    setInterimTranscript('');
    setLiveUserDraft('');
    setLiveAveryDraft('');
    setMicLevel(0);
    setAudioLevel(0);
    setActiveWord('');
    if (!voiceRef.current?.isSpeaking()) setAvatarMode('idle');
  }, []);

  const executeAppCommands = useCallback(
    (commands: AppControlCommand[], opts?: { allowAgentPrompt?: boolean }) => {
      if (!Array.isArray(commands) || commands.length === 0) return;
      for (const cmd of commands) {
        dispatchUnified7AppCommand(cmd);
        switch (cmd.type) {
          case 'navigateView':
            if (cmd.view === 'floating') {
              setFloatingMode(true);
            } else {
              setFloatingMode(false);
              setActiveTab(cmd.view);
            }
            break;
          case 'setVisualMode':
            setVisualMode(cmd.mode);
            break;
          case 'setFraming':
            setFraming(cmd.framing);
            if (cmd.framing === 'full') setVisualMode('3d');
            break;
          case 'setRenderTier':
            setTierOverride(cmd.tier);
            break;
          case 'setTray':
            if (cmd.tab) setTrayTab(cmd.tab);
            setCompoundingTrayOpen(cmd.open);
            if (cmd.open) setDockCollapsed(false);
            break;
          case 'setDockCollapsed':
            setDockCollapsed(cmd.collapsed);
            break;
          case 'setVoiceOutput':
            if (cmd.action === 'mute') {
              setVoiceOutputEnabled(false);
              voiceRef.current?.stopSpeaking();
              liveClientRef.current?.setMuted(true);
              liveClientRef.current?.clearOutputQueue();
              setAudioLevel(0);
              setActiveWord('');
            } else if (cmd.action === 'unmute') {
              setVoiceOutputEnabled(true);
              liveClientRef.current?.setMuted(false);
              liveClientRef.current?.resumeAudio();
              voiceRef.current?.unlockAudio();
            } else if (cmd.action === 'interrupt') {
              liveClientRef.current?.clearOutputQueue();
              voiceRef.current?.stopSpeaking();
              setAudioLevel(0);
              setActiveWord('');
              setAvatarMode(micActiveRef.current ? 'listening' : 'idle');
            } else if (cmd.action === 'greet') {
              if (liveClientRef.current?.isConnected()) {
                liveClientRef.current.sendGreet();
              } else if (opts?.allowAgentPrompt) {
                void sendPromptRef.current?.('Give a concise executive greeting as Avery for UNIFIED7.');
              }
            }
            break;
          case 'setMic':
            if (cmd.active && !micActiveRef.current && !micConnectingRef.current) {
              userMutedMicRef.current = false;
              void startLiveDuplexRef.current?.({ autoGreet: false, silentOnDeny: false });
            } else if (!cmd.active && micActiveRef.current) {
              stopLiveDuplex(true);
            }
            break;
          case 'toggleMedia':
            if (cmd.target === 'camera') void setCameraDesired(cmd.active);
            if (cmd.target === 'screen') void setScreenDesired(cmd.active);
            break;
          case 'switchSession':
            setSessionId(cmd.sessionId || 'principal-studio-1');
            break;
          case 'coordinateAgent':
            if (opts?.allowAgentPrompt) {
              void sendPromptRef.current?.(
                cmd.prompt || `Coordinate with ${cmd.agentId} and report read-only status.`,
              );
            }
            break;
          case 'unified7Action':
            setNotice(`Focused UNIFIED7 module: ${cmd.module}`);
            break;
        }
      }
    },
    [setCameraDesired, setScreenDesired, stopLiveDuplex],
  );

  const sendPrompt = useCallback(
    async (rawText: string) => {
      voiceRef.current?.unlockAudio();
      liveClientRef.current?.resumeAudio();
      const text = rawText.trim();
      if (!text && !cameraActive && !screenActive) return;

      if (text) {
        const nav = routeUnified7NavigationIntent(text);
        if (nav.matched && nav.appletView) {
          if (nav.appletView === 'stage') {
            setFloatingMode(false);
            setActiveTab('stage');
          } else {
            setFloatingMode(true);
          }
        }
        const det = parseDeterministicAppCommands(text, learnedSkillsRef.current);
        if (det.commands.length > 0) {
          executeAppCommands(det.commands, { allowAgentPrompt: false });
        }
      }

      if (liveCallRef.current && liveClientRef.current?.isConnected() && text) {
        setNotice(null);
        liveClientRef.current.sendTextTurn(text);
        setMemoryTurns((prev) => {
          const next: MemoryTurnClient[] = [
            ...prev,
            {
              id: `u-${Date.now()}`,
              role: 'user',
              text,
              source: 'gemini',
              timestamp: new Date().toISOString(),
            },
          ];
          return next.slice(-60);
        });
        return;
      }

      setNotice(null);
      setBusy(true);
      setAvatarMode('thinking');

      const frameDataUrl = captureActiveVisualFrame();
      const userTurn: MemoryTurnClient = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: text || 'Examine what is visible on camera or screen.',
        source: frameDataUrl ? 'vision' : 'gemini',
        timestamp: new Date().toISOString(),
      };
      setMemoryTurns((prev) => {
        const next = [...prev, userTurn].slice(-60);
        if (!inFinanceApp) localStorage.setItem(LOCAL_MEMORY_KEY, JSON.stringify(next));
        return next;
      });

      let replyText = '';
      let replySource: MemoryTurnClient['source'] = 'gemini';

      try {
        const res = await fetch(inFinanceApp ? '/api/v1/ai/chat' : '/api/avery/chat', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(inFinanceApp ? { message: userTurn.text, remember: false } : {
            sessionId,
            message: userTurn.text,
            imageBase64: frameDataUrl || undefined,
            imageMimeType: frameDataUrl ? 'image/jpeg' : undefined,
            contextSummary: `Platform=${hardware.platform}, RenderTier=${hardware.tier}, Framing=${framing}, Agents=${unified7?.agents.length || 7}`,
          }),
        });
        if (inFinanceApp && (res.status === 401 || res.status === 403)) {
          throw new Error('Sign in to UNIFIED7 and complete MFA to use Avery chat.');
        }
        const payload = await res.json();
        // Authenticated text replies cannot issue app commands or transaction tickets.
        const data = inFinanceApp
          ? { ok: payload.success === true && typeof payload.reply === 'string', reply: payload.reply }
          : payload;
        if (res.ok && data.ok && data.reply) {
          replyText = data.reply;
          if (data.encryptionMode) setEncryptionMode(data.encryptionMode);
          if (typeof data.memoryRevision === 'number') setMemoryRevision(data.memoryRevision);
          if (data.knowledge) setKnowledge(data.knowledge as KnowledgeMemoryClient);
          if (Array.isArray(data.appCommands) && data.appCommands.length > 0) {
            executeAppCommands(data.appCommands as AppControlCommand[], {
              allowAgentPrompt: false,
            });
          }
          if (data.stagedIntent) {
            const staged = data.stagedIntent as ExecutionIntentClient;
            if (staged.status === 'VERIFYING_TRUST') {
              prevVerifyingIdsRef.current.add(staged.id);
            }
            setIntents((prev) => [staged, ...prev.filter((i) => i.id !== staged.id)]);
            setTrayTab('execution');
            setCompoundingTrayOpen(true);
            setDockCollapsed(false);
          }
          if (data.telemetry) {
            setTelemetry(data.telemetry as LivePortfolioSnapshotClient);
          }
          if (data.trustPolicy) {
            setTrustPolicy(data.trustPolicy as TrustPolicyClient);
          }
          if (typeof data.rolling24hUsedUsd === 'number') {
            setRolling24hUsedUsd(data.rolling24hUsedUsd);
          }
          if (data.memorySnapshot) {
            if (Array.isArray(data.memorySnapshot.facts)) {
              setMemoryFacts(data.memorySnapshot.facts);
              localStorage.setItem(LOCAL_FACTS_KEY, JSON.stringify(data.memorySnapshot.facts));
            }
            if (Array.isArray(data.memorySnapshot.learnedSkills)) {
              setLearnedSkills(data.memorySnapshot.learnedSkills as LearnedSkillRecord[]);
              localStorage.setItem(
                LOCAL_SKILLS_KEY,
                JSON.stringify(data.memorySnapshot.learnedSkills),
              );
            }
            if (typeof data.memorySnapshot.rollingSummary === 'string') {
              setRollingSummary(data.memorySnapshot.rollingSummary);
            }
            if (typeof data.memorySnapshot.revision === 'number') {
              setMemoryRevision(data.memorySnapshot.revision);
            }
          }
        } else {
          throw new Error(data.message || data.error || 'Cloud unavailable');
        }
      } catch (err) {
        replySource = 'local-fallback';
        const fallbackIntent = parseClientExecutionRequest(userTurn.text);
        if (!inFinanceApp && fallbackIntent) {
          try {
            const intentRes = await fetch('/api/avery/intents/propose', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...fallbackIntent,
                sessionId,
                origin: 'user-chat',
                rationale: userTurn.text.slice(0, 180),
              }),
            });
            const intentJson = await intentRes.json();
            if (intentRes.ok && intentJson.ok && intentJson.ticket) {
              const staged = intentJson.ticket as ExecutionIntentClient;
              if (staged.status === 'VERIFYING_TRUST') {
                prevVerifyingIdsRef.current.add(staged.id);
              }
              setIntents((prev) => [staged, ...prev.filter((i) => i.id !== staged.id)]);
              if (intentJson.trustPolicy) setTrustPolicy(intentJson.trustPolicy as TrustPolicyClient);
              if (typeof intentJson.rolling24hUsedUsd === 'number') {
                setRolling24hUsedUsd(intentJson.rolling24hUsedUsd);
              }
              setTrayTab('execution');
              setCompoundingTrayOpen(true);
              setDockCollapsed(false);
            }
          } catch {
            // ignore offline staging failure
          }
        }
        replyText = inFinanceApp ? 'Avery chat is unavailable. No action was taken.' : buildLocalOfflineReply(
          userTurn.text,
          hardware,
          unified7?.agents.length || 7,
        );
        const reason = err instanceof Error ? err.message : 'Offline';
        setNotice(`Offline/local fallback active (${reason}).`);
      }

      const averyTurn: MemoryTurnClient = {
        id: `a-${Date.now() + 1}`,
        role: 'avery',
        text: replyText,
        source: replySource,
        timestamp: new Date().toISOString(),
      };
      setMemoryTurns((prev) => {
        const next = [...prev, averyTurn].slice(-60);
        if (!inFinanceApp) localStorage.setItem(LOCAL_MEMORY_KEY, JSON.stringify(next));
        return next;
      });

      setBusy(false);
      await speakReply(replyText);
      if (!userMutedMicRef.current && !micActiveRef.current && !micConnectingRef.current) {
        void startLiveDuplexRef.current?.({ autoGreet: false, silentOnDeny: true });
      }
    },
    [cameraActive, screenActive, sessionId, hardware, framing, unified7, speakReply, executeAppCommands],
  );

  sendPromptRef.current = sendPrompt;

  // Stream 1fps camera/screen frames into active Gemini Live call
  useEffect(() => {
    if (!liveCallActive || (!cameraActive && !screenActive)) return;
    const id = window.setInterval(() => {
      const frame = captureActiveVisualFrame();
      if (frame) liveClientRef.current?.sendVideoFrame(frame);
    }, 1000);
    return () => clearInterval(id);
  }, [liveCallActive, cameraActive, screenActive]);

  const startLiveDuplex = useCallback(
    async (options?: { autoGreet?: boolean; silentOnDeny?: boolean }) => {
      const voice = voiceRef.current;
      const liveClient = liveClientRef.current;
      if (!voice || !liveClient || micActiveRef.current || micConnectingRef.current) return;

      const autoGreet = options?.autoGreet ?? false;
      const silentOnDeny = options?.silentOnDeny ?? false;
      micConnectingRef.current = true;
      if (!silentOnDeny) setNotice(null);
      voice.stopSpeaking();
      liveClient.prewarmOutput();
      micActiveRef.current = true;
      setMicActive(true);
      setAvatarMode('listening');
      liveUserRef.current = '';
      liveAveryRef.current = '';

      let deniedMic = false;
      const connected = await liveClient.connect(sessionId, {
        onReady: () => {
          micConnectingRef.current = false;
          liveCallRef.current = true;
          micActiveRef.current = true;
          setLiveCallActive(true);
          setVoiceSource('gemini-tts');
          setAvatarMode('listening');
          liveClient.setMuted(!voiceOutputEnabledRef.current);
          setAudioOutputBlocked(liveClient.isOutputSuspended());
          if (autoGreet) {
            liveClient.sendGreet();
          }
        },
        onAudioBlocked: (blocked) => setAudioOutputBlocked(blocked),
        onSpeakingChange: (speaking) => {
          setAvatarMode(speaking ? 'speaking' : 'listening');
        },
        onAudioLevel: (lvl, word, bands) => {
          setAudioLevel(lvl);
          setActiveWord(word);
          setSpectral(bands);
        },
        onMicLevel: (lvl) => setMicLevel(lvl),
        onInputTranscript: (delta) => {
          liveUserRef.current += delta;
          setLiveUserDraft(liveUserRef.current);
        },
        onOutputTranscript: (delta) => {
          liveAveryRef.current += delta;
          setLiveAveryDraft(liveAveryRef.current);
        },
        onMemoryUpdated: (snapshot) => {
          if (Array.isArray(snapshot.facts)) {
            const nextFacts = snapshot.facts as MemoryFactClient[];
            setMemoryFacts(nextFacts);
            localStorage.setItem(LOCAL_FACTS_KEY, JSON.stringify(nextFacts));
          }
          if (Array.isArray(snapshot.learnedSkills)) {
            setLearnedSkills(snapshot.learnedSkills);
            localStorage.setItem(LOCAL_SKILLS_KEY, JSON.stringify(snapshot.learnedSkills));
          }
          if (typeof snapshot.rollingSummary === 'string') {
            setRollingSummary(snapshot.rollingSummary);
          }
          if (typeof snapshot.revision === 'number') {
            setMemoryRevision(snapshot.revision);
          }
        },
        onKnowledgeUpdated: (nextKnowledge) => {
          if (nextKnowledge && typeof nextKnowledge === 'object') {
            setKnowledge(nextKnowledge as KnowledgeMemoryClient);
          }
        },
        onIntentStaged: (rawTicket) => {
          const ticket = rawTicket as ExecutionIntentClient;
          if (!ticket?.id) return;
          if (ticket.status === 'VERIFYING_TRUST') {
            prevVerifyingIdsRef.current.add(ticket.id);
          }
          setIntents((prev) => [ticket, ...prev.filter((i) => i.id !== ticket.id)]);
          setTrayTab('execution');
          setCompoundingTrayOpen(true);
          setDockCollapsed(false);
        },
        onIntentUpdated: (payload) => {
          const ticket = payload?.ticket as ExecutionIntentClient;
          if (!ticket?.id) return;
          prevVerifyingIdsRef.current.delete(ticket.id);
          setIntents((prev) => {
            const exists = prev.some((i) => i.id === ticket.id);
            return exists ? prev.map((i) => (i.id === ticket.id ? ticket : i)) : [ticket, ...prev];
          });
          if (payload?.trustPolicy) setTrustPolicy(payload.trustPolicy as TrustPolicyClient);
          if (typeof payload?.rolling24hUsedUsd === 'number') {
            setRolling24hUsedUsd(payload.rolling24hUsedUsd);
          }
          if (ticket.status === 'AUTHORIZED_HANDOFF' && dispatchAuthorizedTicketOnce(ticket)) {
            setNotice(
              `Trust System verified in background: ${ticket.action.toUpperCase()} ${ticket.amount} ${ticket.fromAsset} dispatched to ${ticket.targetModule}.`,
            );
            void loadMemory(sessionId);
          } else if (ticket.trustVerification?.escalatedReason) {
            setNotice(`Trust System escalated for confirmation: ${ticket.trustVerification.escalatedReason}`);
          }
        },
        onTelemetryUpdated: (payload) => {
          if (payload?.snapshot && typeof payload.snapshot === 'object') {
            setTelemetry(payload.snapshot as LivePortfolioSnapshotClient);
          }
          if (payload?.trustPolicy) {
            setTrustPolicy(payload.trustPolicy as TrustPolicyClient);
          }
          if (typeof payload?.rolling24hUsedUsd === 'number') {
            setRolling24hUsedUsd(payload.rolling24hUsedUsd);
          }
        },
        onAppCommands: (commands) => {
          executeAppCommands(commands, { allowAgentPrompt: false });
        },
        onTurnComplete: () => {
          const uText = liveUserRef.current.trim();
          const aText = liveAveryRef.current.trim();
          liveUserRef.current = '';
          liveAveryRef.current = '';
          setLiveUserDraft('');
          setLiveAveryDraft('');
          if (uText) {
            const nav = routeUnified7NavigationIntent(uText);
            if (nav.matched && nav.appletView) {
              if (nav.appletView === 'stage') {
                setFloatingMode(false);
                setActiveTab('stage');
              } else {
                setFloatingMode(true);
              }
            }
            const det = parseDeterministicAppCommands(uText, learnedSkillsRef.current);
            if (det.commands.length > 0) {
              executeAppCommands(det.commands, { allowAgentPrompt: false });
            }
          }
          if (uText || aText) {
            const now = new Date().toISOString();
            setMemoryTurns((prev) => {
              const appended: MemoryTurnClient[] = [];
              if (uText) appended.push({ id: `lu-${Date.now()}`, role: 'user', text: uText, source: 'gemini', timestamp: now });
              if (aText) appended.push({ id: `la-${Date.now() + 1}`, role: 'avery', text: aText, source: 'gemini', timestamp: now });
              const next = [...prev, ...appended].slice(-60);
              if (!inFinanceApp) localStorage.setItem(LOCAL_MEMORY_KEY, JSON.stringify(next));
              return next;
            });
          }
        },
        onInterrupted: () => {
          setAudioLevel(0);
          setActiveWord('');
          setSpectral(undefined);
          setAvatarMode('listening');
          setNotice('Interrupted — Avery is listening.');
        },
        onError: (reason) => {
          if (reason.toLowerCase().includes('denied')) {
            deniedMic = true;
          }
          if (!liveCallRef.current && !silentOnDeny) {
            setNotice(`Live stream fallback (${reason}); using SpeechRecognition duplex.`);
          }
        },
        onClose: () => {
          liveCallRef.current = false;
          micActiveRef.current = false;
          micConnectingRef.current = false;
          setLiveCallActive(false);
          setMicActive(false);
          setAvatarMode('idle');
        },
      });

      micConnectingRef.current = false;
      if (connected) return;

      if (deniedMic) {
        micActiveRef.current = false;
        setMicActive(false);
        setAvatarMode('idle');
        if (!silentOnDeny) {
          setNotice('Allow microphone access so Avery can hear you right away.');
        }
        return;
      }

      // Fallback to SpeechRecognition + VAD barge-in duplex
      await voice.startListening({
        onInterim: (t) => setInterimTranscript(t),
        onTranscript: (finalText) => {
          setInterimTranscript('');
          void sendPrompt(finalText);
        },
        onBargeIn: () => {
          setAudioLevel(0);
          setActiveWord('');
          setAvatarMode('listening');
          setNotice('Barge-in detected: paused Avery to listen.');
        },
        onMicLevel: (lvl) => setMicLevel(lvl),
        onError: (msg) => {
          if (msg.toLowerCase().includes('denied')) {
            micActiveRef.current = false;
            setMicActive(false);
            setAvatarMode('idle');
          }
          if (!silentOnDeny) setNotice(msg);
        },
      });
    },
    [sessionId, sendPrompt, executeAppCommands, dispatchAuthorizedTicketOnce, loadMemory],
  );

  startLiveDuplexRef.current = startLiveDuplex;

  // Immediately arm microphone listening on load and unlock Web Audio on first interaction
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!userMutedMicRef.current && !micActiveRef.current) {
        void startLiveDuplex({ autoGreet: false, silentOnDeny: true });
      }
    }, 250);

    const handleFirstGesture = (ev: Event) => {
      voiceRef.current?.unlockAudio();
      liveClientRef.current?.resumeAudio();
      if (!liveClientRef.current?.isOutputSuspended()) {
        setAudioOutputBlocked(false);
      }
      const target = ev.target as HTMLElement | null;
      if (target?.closest('button, [role="button"], input, textarea, select, a')) return;
      if (
        !userMutedMicRef.current &&
        !micActiveRef.current &&
        !micConnectingRef.current &&
        !voiceRef.current?.isSpeaking()
      ) {
        void startLiveDuplex({ autoGreet: false, silentOnDeny: false });
      }
    };

    window.addEventListener('pointerdown', handleFirstGesture, { capture: true });
    window.addEventListener('touchstart', handleFirstGesture, { capture: true });
    window.addEventListener('keydown', handleFirstGesture, { capture: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', handleFirstGesture, { capture: true });
      window.removeEventListener('touchstart', handleFirstGesture, { capture: true });
      window.removeEventListener('keydown', handleFirstGesture, { capture: true });
    };
  }, [startLiveDuplex]);

  const toggleMic = async () => {
    unlockAllAudio();
    if (micActiveRef.current) {
      stopLiveDuplex(true);
      return;
    }
    userMutedMicRef.current = false;
    await startLiveDuplex({ autoGreet: true, silentOnDeny: false });
  };

  const handlePortraitInteract = useCallback(() => {
    setVoiceOutputEnabled(true);
    voiceRef.current?.unlockAudio();
    liveClientRef.current?.setMuted(false);
    liveClientRef.current?.resumeAudio();
    setAudioOutputBlocked(false);
    if (liveClientRef.current?.isConnected()) {
      if (avatarMode === 'speaking') {
        liveClientRef.current.clearOutputQueue();
        setAudioLevel(0);
        setActiveWord('');
        setAvatarMode('listening');
      } else {
        liveClientRef.current.sendGreet();
      }
      return;
    }
    if (voiceRef.current?.isSpeaking()) {
      voiceRef.current.stopSpeaking();
      setAudioLevel(0);
      setActiveWord('');
      setAvatarMode(micActive ? 'listening' : 'idle');
      return;
    }
    if (!busy) {
      void sendPrompt(
        'Give a brief, charismatic live broadcast greeting introducing yourself as Avery for UNIFIED7 and ask what we should focus on first.',
      );
    }
  }, [avatarMode, busy, micActive, sendPrompt]);

  const toggleCamera = () => void setCameraDesired(!cameraActiveRef.current);
  const toggleScreen = () => void setScreenDesired(!screenActiveRef.current);

  const handleModelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVisualMode('3d');
    await new Promise((r) => setTimeout(r, 80));
    if (!stageControllerRef.current) return;
    try {
      const loaded = await stageControllerRef.current.loadVrmOrGlb(file);
      setCustomModelLabel(`${loaded.name} (${loaded.format.toUpperCase()})`);
      setNotice(`Loaded ${loaded.format.toUpperCase()} digital human rig.`);
    } catch {
      setNotice('Unable to parse model file. Please provide a valid .vrm or .glb binary.');
    }
    e.target.value = '';
  };

  const handleClearMemory = async () => {
    localStorage.removeItem(LOCAL_MEMORY_KEY);
    localStorage.removeItem(LOCAL_FACTS_KEY);
    localStorage.removeItem(LOCAL_SKILLS_KEY);
    setMemoryTurns([]);
    setMemoryFacts([]);
    setLearnedSkills([]);
    setIntents([]);
    setRollingSummary('');
    await fetch(`/api/avery/memory?sessionId=${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }).catch(() => {});
  };

  const handleRefreshTelemetry = useCallback(async () => {
    await loadTelemetry(sessionId);
  }, [sessionId, loadTelemetry]);

  const handleAddWallet = useCallback(
    async (address: string, label?: string) => {
      try {
        const res = await fetch('/api/avery/telemetry/wallets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, address, label }),
        });
        const data = await res.json();
        if (res.ok && data.ok && data.snapshot) {
          setTelemetry(data.snapshot as LivePortfolioSnapshotClient);
          setNotice(null);
        } else {
          setNotice(`Invalid wallet address: ${data.error || 'Provide a valid 0x EVM or Solana public address.'}`);
        }
      } catch {
        setNotice('Unable to link watch wallet right now.');
      }
    },
    [sessionId],
  );

  const handleRemoveWallet = useCallback(
    async (walletId: string) => {
      try {
        const res = await fetch(
          `/api/avery/telemetry/wallets?sessionId=${encodeURIComponent(sessionId)}&walletId=${encodeURIComponent(walletId)}`,
          { method: 'DELETE' },
        );
        const data = await res.json();
        if (res.ok && data.ok && data.snapshot) {
          setTelemetry(data.snapshot as LivePortfolioSnapshotClient);
        }
      } catch {
        setNotice('Unable to remove watch wallet right now.');
      }
    },
    [sessionId],
  );

  const handleUpdateTrustPolicy = useCallback(
    async (payload: {
      mode?: 'manual-challenge' | 'trust-mesh-auto';
      maxPerTxUsd?: number;
      maxDailyUsd?: number;
      delegatedWallet?: string;
    }) => {
      try {
        const res = await fetch('/api/avery/trust-policy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, ...payload }),
        });
        const data = await res.json();
        const nextPolicy = (data.trustPolicy || data.policy) as TrustPolicyClient | undefined;
        if (res.ok && data.ok && nextPolicy) {
          setTrustPolicy(nextPolicy);
          if (typeof data.rolling24hUsedUsd === 'number') {
            setRolling24hUsedUsd(data.rolling24hUsedUsd);
          }
          setNotice(
            nextPolicy.mode === 'trust-mesh-auto'
              ? `Voice & Session Trust System active up to $${nextPolicy.maxPerTxUsd}/tx ($${nextPolicy.maxDailyUsd}/24h).`
              : 'Trust System switched to manual confirmation mode.',
          );
        }
      } catch {
        setNotice('Unable to update Trust System mandate right now.');
      }
    },
    [sessionId],
  );

  const handleConnectBrowserWallet = useCallback(async () => {
    setConnectingWallets(true);
    setNotice('Connecting UNIFIED7 Trust Mesh wallets & loading live multi-chain assets...');

    let browserAddress: string | undefined;
    try {
      const ethereum = (
        window as unknown as {
          ethereum?: { request: (args: { method: string }) => Promise<string[]> };
        }
      ).ethereum;
      if (ethereum) {
        const accounts = await ethereum.request({ method: 'eth_requestAccounts' });
        if (Array.isArray(accounts) && typeof accounts[0] === 'string' && accounts[0].trim()) {
          browserAddress = accounts[0].trim();
        }
      }
    } catch {
      // Optional browser EIP-1193 extension rejected or absent; continue with UNIFIED7 Trust Mesh config
    }

    try {
      const res = await fetch('/api/avery/telemetry/connect-unified7', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          browserAddress,
          enableTrustAutoSign: true,
          repo: knowledge?.repoFullName,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.snapshot) {
        throw new Error(data.error || 'Unable to load UNIFIED7 Trust Mesh wallets.');
      }

      const snap = data.snapshot as LivePortfolioSnapshotClient;
      setTelemetry(snap);
      if (data.trustPolicy) {
        setTrustPolicy(data.trustPolicy as TrustPolicyClient);
      }
      if (typeof data.rolling24hUsedUsd === 'number') {
        setRolling24hUsedUsd(data.rolling24hUsedUsd);
      }
      void loadMemory(sessionId);

      setTrayTab('tiles');
      setCompoundingTrayOpen(true);
      setDockCollapsed(false);

      const walletCount = snap.wallets?.length ?? data.walletCount ?? 0;
      const usdPart =
        snap.totalLiquidUsd !== null && snap.totalLiquidUsd !== undefined
          ? ` ($${snap.totalLiquidUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} live USD)`
          : '';
      const ownerTag = snap.unified7Profile?.ensDomain || snap.unified7Profile?.owner || 'UNIFIED7';
      setNotice(`Connected ${ownerTag}: ${walletCount} wallets & multi-chain assets loaded${usdPart}.`);
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : 'Unable to connect UNIFIED7 Trust Mesh wallets right now.',
      );
    } finally {
      setConnectingWallets(false);
    }
  }, [sessionId, knowledge?.repoFullName, loadMemory]);

  const handleProposeIntent = useCallback(
    async (payload: {
      action: ExecutionIntentClient['action'];
      fromAsset: string;
      toAsset: string;
      amount: number;
      recipientAddress?: string;
      maxSlippageBps: number;
      network: string;
    }) => {
      try {
        const res = await fetch('/api/avery/intents/propose', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, sessionId, origin: 'tray-builder' }),
        });
        const data = await res.json();
        if (res.ok && data.ok && data.ticket) {
          const ticket = data.ticket as ExecutionIntentClient;
          if (ticket.status === 'VERIFYING_TRUST') {
            prevVerifyingIdsRef.current.add(ticket.id);
          }
          setIntents((prev) => [ticket, ...prev.filter((i) => i.id !== ticket.id)]);
          if (data.trustPolicy) setTrustPolicy(data.trustPolicy as TrustPolicyClient);
          if (typeof data.rolling24hUsedUsd === 'number') {
            setRolling24hUsedUsd(data.rolling24hUsedUsd);
          }
          setTrayTab('execution');
          setCompoundingTrayOpen(true);
          setNotice(null);
        } else {
          setNotice(`Blocked by Trust System policy: ${data.error || 'Invalid parameters'}.`);
        }
      } catch {
        setNotice('Unable to stage execution intent right now.');
      }
    },
    [sessionId],
  );

  const handleAuthorizeIntent = useCallback(
    async (intentId: string, confirmationInput: string) => {
      try {
        const res = await fetch(`/api/avery/intents/${encodeURIComponent(intentId)}/authorize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, confirmationInput }),
        });
        const data = await res.json();
        if (res.ok && data.ok && data.ticket) {
          const ticket = data.ticket as ExecutionIntentClient;
          setIntents((prev) => prev.map((item) => (item.id === ticket.id ? ticket : item)));
          dispatchAuthorizedTicketOnce(ticket);
          if (typeof data.rolling24hUsedUsd === 'number') {
            setRolling24hUsedUsd(data.rolling24hUsedUsd);
          }
          setNotice(null);
          await loadMemory(sessionId);
          void speakReply(
            `Confirmed. I sealed your ${ticket.action} of ${ticket.amount} ${ticket.fromAsset}${ticket.recipientAddress ? '' : ` to ${ticket.toAsset}`} on ${ticket.network} and handed it off to ${ticket.targetModule}.`,
          );
        } else {
          setNotice(`Authorization failed: ${data.error || 'Confirmation phrase mismatch'}.`);
        }
      } catch {
        setNotice('Unable to authorize execution intent right now.');
      }
    },
    [sessionId, loadMemory, speakReply, dispatchAuthorizedTicketOnce],
  );

  const handleRejectIntent = useCallback(
    async (intentId: string) => {
      try {
        const res = await fetch(`/api/avery/intents/${encodeURIComponent(intentId)}/reject`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        });
        const data = await res.json();
        if (res.ok && data.ok && data.ticket) {
          const ticket = data.ticket as ExecutionIntentClient;
          setIntents((prev) => prev.map((item) => (item.id === ticket.id ? ticket : item)));
          setNotice('Order cancelled before handoff.');
        }
      } catch {
        setNotice('Unable to cancel intent right now.');
      }
    },
    [sessionId],
  );

  const handleSaveFact = async (text: string, category: string) => {
    try {
      const res = await fetch('/api/avery/memory/fact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, text, category, pinned: true }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.snapshot) {
        setMemoryFacts(data.snapshot.facts || []);
        localStorage.setItem(LOCAL_FACTS_KEY, JSON.stringify(data.snapshot.facts || []));
        setNotice(null);
      } else if (data.error === 'SECRET_CONTENT_REJECTED') {
        setNotice('Secrets, private keys, and credentials are never stored in Avery memory.');
      }
    } catch {
      setNotice('Unable to save memory fact right now.');
    }
  };

  const handleRemoveFact = async (factId: string) => {
    try {
      const res = await fetch(
        `/api/avery/memory/fact?sessionId=${encodeURIComponent(sessionId)}&factId=${encodeURIComponent(factId)}`,
        { method: 'DELETE' },
      );
      const data = await res.json();
      if (res.ok && data.ok && data.snapshot) {
        setMemoryFacts(data.snapshot.facts || []);
        localStorage.setItem(LOCAL_FACTS_KEY, JSON.stringify(data.snapshot.facts || []));
      }
    } catch {
      setNotice('Unable to remove memory fact right now.');
    }
  };

  const handleTeachSkill = async (payload: {
    name?: string;
    triggerPhrase: string;
    description: string;
  }) => {
    const det = parseDeterministicAppCommands(payload.description, []);
    try {
      const res = await fetch('/api/avery/skills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          name: payload.name || payload.triggerPhrase,
          triggerPhrase: payload.triggerPhrase,
          description: payload.description,
          commands: det.commands,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.snapshot) {
        const nextSkills = (data.snapshot.learnedSkills || []) as LearnedSkillRecord[];
        setLearnedSkills(nextSkills);
        localStorage.setItem(LOCAL_SKILLS_KEY, JSON.stringify(nextSkills));
        setNotice(`Learned workflow "${payload.triggerPhrase}".`);
      } else if (data.error === 'SECRET_CONTENT_REJECTED') {
        setNotice('Secrets, account numbers, and private keys are never saved in workflows.');
      }
    } catch {
      setNotice('Unable to save learned workflow right now.');
    }
  };

  const handleRemoveSkill = async (skillId: string) => {
    try {
      const res = await fetch(
        `/api/avery/skills?sessionId=${encodeURIComponent(sessionId)}&skillId=${encodeURIComponent(skillId)}`,
        { method: 'DELETE' },
      );
      const data = await res.json();
      if (res.ok && data.ok && data.snapshot) {
        const nextSkills = (data.snapshot.learnedSkills || []) as LearnedSkillRecord[];
        setLearnedSkills(nextSkills);
        localStorage.setItem(LOCAL_SKILLS_KEY, JSON.stringify(nextSkills));
      }
    } catch {
      setNotice('Unable to remove learned workflow right now.');
    }
  };

  const handleRunSkill = async (skill: LearnedSkillRecord) => {
    if (skill.commands.length > 0) {
      executeAppCommands(skill.commands, { allowAgentPrompt: true });
    }
    await sendPrompt(skill.description);
  };

  const lastAveryTurn = [...memoryTurns].reverse().find((t) => t.role === 'avery');
  const lastUserTurn = [...memoryTurns].reverse().find((t) => t.role === 'user');

  const showFullStage = activeTab === 'stage' && !floatingMode;

  return (
    <div className="min-h-screen bg-[#0B0D11] text-[#F3F1EC] flex flex-col">
      <div role="note" className="sticky top-0 z-50 shrink-0 bg-[#302419] text-[#ffe2bb] text-center text-xs px-3 py-1">
        Public studio · Local replies only · No account access or transactions · Don’t enter private data
      </div>
      {/* Top Bar Contract: 3 zones with compact preview responsiveness */}
      <header className="h-14 sm:h-[64px] px-3 sm:px-6 border-b border-white/[0.08] flex items-center justify-between gap-3 sm:gap-6 bg-[#0B0D11] shrink-0 z-30">
        <a
          href="#stage"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('stage');
            setFloatingMode(false);
          }}
          className="font-display text-lg sm:text-xl tracking-tight text-[#F3F1EC] whitespace-nowrap shrink-0"
        >
          Avery
        </a>

        <nav className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm text-[#9BA1AC] overflow-x-auto">
          {(
            [
              { id: 'stage', label: 'Stage' },
              { id: 'capabilities', label: 'Capabilities' },
              { id: 'architecture', label: 'Architecture' },
              { id: 'readiness', label: 'Readiness' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                if (item.id !== 'stage') setFloatingMode(false);
              }}
              className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
                activeTab === item.id && !floatingMode
                  ? 'text-[#F3F1EC] border-b border-[#D4A373]'
                  : 'hover:text-[#F3F1EC]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              if (floatingMode) {
                setFloatingMode(false);
                setActiveTab('stage');
              } else {
                setFloatingMode(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-medium bg-[#181C25] border border-white/10 text-[#F3F1EC] rounded-lg hover:bg-[#232936] transition-colors whitespace-nowrap shrink-0"
          >
            {floatingMode ? (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Expand Stage</span>
                <span className="sm:hidden">Stage</span>
              </>
            ) : (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Floating Mode</span>
                <span className="sm:hidden">Float</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 relative min-h-0">
        {showFullStage ? (
          <div className="flex flex-col w-full h-[calc(100dvh-56px)] sm:h-[calc(100dvh-64px)] overflow-hidden bg-[#0B0D11]">
            {/* Flexible Stage Viewport: scales portrait cleanly above the dock with zero overlap */}
            <div className="relative flex-1 min-h-0 w-full overflow-hidden">
              {visualMode === 'broadcast' ? (
                <AveryBroadcastPortrait
                  mode={avatarMode}
                  audioLevel={audioLevel}
                  activeWord={activeWord}
                  spectral={spectral}
                  hardware={hardware}
                  onInteract={handlePortraitInteract}
                />
              ) : (
                <AveryStage3D
                  mode={avatarMode}
                  framing={framing}
                  audioLevel={audioLevel}
                  activeWord={activeWord}
                  spectral={spectral}
                  hardware={hardware}
                  onControllerReady={(ctrl) => {
                    stageControllerRef.current = ctrl;
                  }}
                />
              )}

              {/* Top-Left Clean Unboxed Studio Metadata */}
              <div className="hidden sm:block absolute top-3 left-4 z-10 pointer-events-none space-y-0.5 max-w-[min(420px,62vw)]">
                <p className="text-[11px] text-[#9BA1AC] tabular-nums truncate">
                  {visualMode === 'broadcast'
                    ? 'REID AI Broadcast Studio'
                    : customModelLabel || '3D Articulated Rig'}
                  <span aria-hidden="true"> · </span>
                  {voiceSource === 'gemini-tts' ? 'Kore Neural Voice' : 'Device Neural Voice'}
                  <span aria-hidden="true"> · </span>
                  {trustPolicy?.mode === 'trust-mesh-auto' ? 'Trust Mesh Auto-Sign' : 'Trust Gate: Manual'}
                  {telemetry?.totalLiquidUsd !== null && telemetry?.totalLiquidUsd !== undefined ? (
                    <>
                      <span aria-hidden="true"> · </span>
                      {`Portfolio $${telemetry.totalLiquidUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </>
                  ) : telemetry?.spotQuotes?.BTC ? (
                    <>
                      <span aria-hidden="true"> · </span>
                      {`BTC $${telemetry.spotQuotes.BTC.priceUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })}`}
                    </>
                  ) : null}
                </p>
                <p className="font-display text-base text-[#F3F1EC]">
                  {avatarMode === 'speaking'
                    ? 'Speaking'
                    : avatarMode === 'listening'
                      ? 'Listening for voice or barge-in'
                      : avatarMode === 'thinking'
                        ? 'Synthesizing response'
                        : 'Ready for conversation'}
                </p>
              </div>

            {/* Active Vision Thumbnails (only rendered when user grants explicit permission) */}
            {(cameraActive || screenActive) && (
              <div className="absolute top-5 right-6 z-10 flex items-center gap-3">
                {cameraActive && (
                  <div className="w-36 aspect-video rounded-lg overflow-hidden border border-white/15 bg-[#11141B]">
                    <video
                      ref={cameraVideoRef}
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                {screenActive && (
                  <div className="w-40 aspect-video rounded-lg overflow-hidden border border-white/15 bg-[#11141B]">
                    <video
                      ref={screenVideoRef}
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>
            )}

            {audioOutputBlocked && voiceOutputEnabled && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20">
                <button
                  type="button"
                  onClick={() => {
                    setVoiceOutputEnabled(true);
                    unlockAllAudio();
                    setNotice('Avery audio output enabled.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#D4A373] text-[#0B0D11] rounded-lg shadow-lg hover:bg-[#dfb387] whitespace-nowrap"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Tap to Enable Avery Sound
                </button>
              </div>
            )}

            </div>

            {/* Docked Bottom Control Panel (responsive preview fit, never clips stage) */}
            <div className="shrink-0 z-20 w-full max-w-[960px] mx-auto px-2 sm:px-4 pb-2 sm:pb-3 pt-1">
              <div className="flex justify-center mb-1">
                <button
                  type="button"
                  onClick={() => setDockCollapsed((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-0.5 text-[11px] font-medium bg-[#14171E] border border-white/15 text-[#C7CCD6] rounded-md hover:text-[#F3F1EC] whitespace-nowrap"
                >
                  {dockCollapsed ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      Show Controls
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      Hide Controls
                    </>
                  )}
                </button>
              </div>

              {!dockCollapsed && (
              <div className="bg-[#12151C]/95 border border-white/15 rounded-xl p-2.5 sm:p-3.5 space-y-2 shadow-2xl">
                {/* Editorial REID AI Subtitle Dialogue Strip */}
                <div className="space-y-1 min-h-[28px]">
                  {liveUserDraft || interimTranscript ? (
                    <p className="text-xs text-[#D4A373] italic truncate">
                      Hearing: “{liveUserDraft || interimTranscript}”
                    </p>
                  ) : lastUserTurn ? (
                    <p className="text-[11px] text-[#9BA1AC] truncate">You: {lastUserTurn.text}</p>
                  ) : null}
                  <p className="font-display text-xs sm:text-sm text-[#F3F1EC] leading-snug line-clamp-2">
                    {liveAveryDraft
                      ? liveAveryDraft
                      : lastAveryTurn
                        ? lastAveryTurn.text
                        : micActive
                          ? 'I am listening live — speak to me right away or interrupt anytime.'
                          : 'Hi, I’m Avery. Ask me about this studio. Conversations clear when you refresh.'}
                  </p>
                  {!lastAveryTurn && !liveAveryDraft && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {[
                        'Inspect our UNIFIED7 Trust Mesh connections',
                        'Show live balance tiles and spot prices',
                        'Switch to full body 3D rig and open trade tray',
                      ].map((starter) => (
                        <button
                          key={starter}
                          type="button"
                          onClick={() => void sendPrompt(starter)}
                          className="px-2 py-0.5 text-[11px] bg-[#1A1E28] border border-white/10 rounded-md text-[#C7CCD6] hover:text-[#F3F1EC] hover:border-[#D4A373]/50 transition-colors"
                        >
                          {starter}
                        </button>
                      ))}
                    </div>
                  )}
                  {notice && <p className="text-[11px] text-amber-300 line-clamp-1">{notice}</p>}
                </div>

                {/* Collapsible UNIFIED7 Execution Gate & Compounding Tray */}
                {compoundingTrayOpen && (
                  <div className="border border-white/10 rounded-lg bg-[#161A23] p-2.5 sm:p-3 space-y-2.5 max-h-[min(36dvh,280px)] overflow-y-auto">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                      <div className="flex flex-wrap items-center gap-1 p-0.5 bg-[#11141B] border border-white/10 rounded-md">
                        <button
                          type="button"
                          onClick={() => setTrayTab('tiles')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                            trayTab === 'tiles'
                              ? 'bg-[#282E3D] text-[#F3F1EC]'
                              : 'text-[#9BA1AC] hover:text-[#F3F1EC]'
                          }`}
                        >
                          Balances & Trust
                        </button>
                        <button
                          type="button"
                          onClick={() => setTrayTab('execution')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                            trayTab === 'execution'
                              ? 'bg-[#282E3D] text-[#F3F1EC]'
                              : 'text-[#9BA1AC] hover:text-[#F3F1EC]'
                          }`}
                        >
                          {`Send & Trade (${intents.filter((i) => i.status === 'PENDING_USER_APPROVAL' || i.status === 'VERIFYING_TRUST').length})`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTrayTab('compounding')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                            trayTab === 'compounding'
                              ? 'bg-[#282E3D] text-[#F3F1EC]'
                              : 'text-[#9BA1AC] hover:text-[#F3F1EC]'
                          }`}
                        >
                          Yield & Memory
                        </button>
                        <button
                          type="button"
                          onClick={() => setTrayTab('github')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                            trayTab === 'github'
                              ? 'bg-[#282E3D] text-[#F3F1EC]'
                              : 'text-[#9BA1AC] hover:text-[#F3F1EC]'
                          }`}
                        >
                          GitHub & Files
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#9BA1AC] hidden sm:inline">
                          {trustPolicy?.mode === 'trust-mesh-auto'
                            ? 'Voice Trust Auto-Sign active'
                            : 'Manual confirmation active'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCompoundingTrayOpen(false)}
                          className="px-2 py-1 text-[11px] text-[#9BA1AC] hover:text-[#F3F1EC] bg-[#1D222E] border border-white/10 rounded"
                        >
                          Close
                        </button>
                      </div>
                    </div>

                    {trayTab === 'tiles' ? (
                      <LivePortfolioAndTrustSection
                        compact
                        telemetry={telemetry}
                        trustPolicy={trustPolicy}
                        rolling24hUsedUsd={rolling24hUsedUsd}
                        connectingWallet={connectingWallets}
                        onRefreshTelemetry={handleRefreshTelemetry}
                        onAddWallet={handleAddWallet}
                        onRemoveWallet={handleRemoveWallet}
                        onConnectBrowserWallet={handleConnectBrowserWallet}
                        onUpdateTrustPolicy={handleUpdateTrustPolicy}
                      />
                    ) : trayTab === 'github' ? (
                      <GitHubKnowledgeSection
                        compact
                        sessionId={sessionId}
                        authStatus={githubAuth}
                        knowledge={knowledge}
                        memoryRevision={memoryRevision}
                        onRefreshAuth={loadGitHubAuth}
                        onSyncKnowledge={handleSyncKnowledge}
                        onAskAvery={(prompt) => void sendPrompt(prompt)}
                        onConnectWallets={handleConnectBrowserWallet}
                        connectingWallets={connectingWallets}
                      />
                    ) : trayTab === 'execution' ? (
                      <ExecutionGateSection
                        compact
                        intents={intents}
                        trustPolicy={trustPolicy}
                        onProposeIntent={handleProposeIntent}
                        onAuthorizeIntent={handleAuthorizeIntent}
                        onRejectIntent={handleRejectIntent}
                      />
                    ) : (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {UNIFIED7_COMPOUNDING_PLAYS.map((play) => (
                            <button
                              key={play.id}
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                void sendPrompt(play.prompt);
                              }}
                              className="text-left p-2.5 rounded-lg bg-[#11141B] border border-white/[0.08] hover:border-[#D4A373]/50 disabled:opacity-50 transition-colors"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] text-[#D4A373]">{play.module}</span>
                                <span className="text-[11px] text-[#9BA1AC] truncate">{play.label}</span>
                              </div>
                              <p className="text-[11px] text-[#C7CCD6] mt-1 line-clamp-1">{play.focus}</p>
                            </button>
                          ))}
                        </div>

                        <div className="border-t border-white/[0.08] pt-2.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-[#F3F1EC]">
                              Compounding Session Intelligence · {memoryFacts.length} facts
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void sendPrompt(
                                    'Synthesize the highest-leverage insight from our session so far into one concise strategic takeaway I should remember.',
                                  )
                                }
                                className="px-2.5 py-1 text-[11px] font-medium bg-[#231D15] border border-[#D4A373]/40 text-[#E8C59E] rounded hover:border-[#D4A373] disabled:opacity-50 whitespace-nowrap"
                              >
                                Compound Key Insight
                              </button>
                              <button
                                type="button"
                                onClick={() => setFloatingMode(true)}
                                className="px-2.5 py-1 text-[11px] bg-[#1D222E] border border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC] rounded whitespace-nowrap"
                              >
                                Open Memory Vault
                              </button>
                            </div>
                          </div>
                          <p className="text-[11px] text-[#9BA1AC] line-clamp-2">
                            {rollingSummary ||
                              'No rolling summary synthesized yet — converse with Avery or pin an insight below.'}
                          </p>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={trayInsightDraft}
                              onChange={(e) => setTrayInsightDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const clean = trayInsightDraft.trim();
                                  if (!clean) return;
                                  setTrayInsightDraft('');
                                  void handleSaveFact(clean, 'decision');
                                }
                              }}
                              placeholder="Private memory is unavailable in the public studio"
                              className="flex-1 bg-[#11141B] border border-white/10 rounded px-2.5 py-1.5 text-[11px] text-[#F3F1EC] placeholder:text-[#6E7582] focus:outline-none focus:border-[#D4A373]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const clean = trayInsightDraft.trim();
                                if (!clean) return;
                                setTrayInsightDraft('');
                                void handleSaveFact(clean, 'decision');
                              }}
                              className="px-2.5 py-1.5 text-[11px] font-medium bg-[#D4A373] text-[#0B0D11] rounded hover:bg-[#dfb387] whitespace-nowrap"
                            >
                              Pin Insight
                            </button>
                          </div>
                        </div>

                        <LearnedSkillsSection
                          compact
                          skills={learnedSkills}
                          onTeachSkill={handleTeachSkill}
                          onRemoveSkill={handleRemoveSkill}
                          onRunSkill={handleRunSkill}
                        />
                      </>
                    )}
                  </div>
                )}

                {/* Conversation Input Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!inputText.trim() && !cameraActive && !screenActive) return;
                    const msg = inputText;
                    setInputText('');
                    void sendPrompt(msg);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Speak or type to Avery..."
                    className="flex-1 min-w-0 bg-[#1A1E28] border border-white/10 rounded-lg px-3 py-2 text-xs sm:text-sm text-[#F3F1EC] placeholder:text-[#6E7582] focus:outline-none focus:border-[#D4A373]"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold bg-[#D4A373] text-[#0B0D11] rounded-lg hover:bg-[#dfb387] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {busy ? 'Thinking' : 'Send'}
                  </button>
                </form>

                {/* Unified Interactive Dock Controls */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/[0.08] text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void toggleMic()}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        micActive
                          ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                          : 'bg-[#1A1E28] border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC]'
                      }`}
                    >
                      {micActive ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                      {micActive
                        ? `${liveCallActive ? 'Live' : 'Mic'} (${Math.round(micLevel * 100)}%)`
                        : 'Live Call'}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handlePortraitInteract}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#231D15] border border-[#D4A373]/40 text-[#E8C59E] hover:text-[#F3F1EC] hover:border-[#D4A373] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Volume2 className="w-3 h-3" />
                      {avatarMode === 'speaking' ? 'Pause' : 'Speak'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (liveClientRef.current?.isConnected() && avatarMode === 'speaking') {
                          liveClientRef.current.clearOutputQueue();
                          setAudioLevel(0);
                          setAvatarMode('listening');
                        } else if (voiceRef.current?.isSpeaking()) {
                          voiceRef.current.stopSpeaking();
                          setAudioLevel(0);
                          setAvatarMode(micActive ? 'listening' : 'idle');
                        } else {
                          const nextEnabled = !voiceOutputEnabled;
                          setVoiceOutputEnabled(nextEnabled);
                          liveClientRef.current?.setMuted(!nextEnabled);
                          if (nextEnabled) {
                            voiceRef.current?.unlockAudio();
                            liveClientRef.current?.resumeAudio();
                            setAudioOutputBlocked(false);
                          }
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border whitespace-nowrap shrink-0 ${
                        !voiceOutputEnabled
                          ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                          : 'bg-[#1A1E28] border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC]'
                      }`}
                    >
                      {voiceOutputEnabled ? (
                        <Volume2 className="w-3 h-3" />
                      ) : (
                        <VolumeX className="w-3 h-3" />
                      )}
                      {avatarMode === 'speaking'
                        ? 'Interrupt'
                        : voiceOutputEnabled
                          ? 'Voice On'
                          : 'Muted'}
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleCamera()}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        cameraActive
                          ? 'bg-[#292218] border-[#D4A373]/50 text-[#D4A373]'
                          : 'bg-[#1A1E28] border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC]'
                      }`}
                    >
                      {cameraActive ? <Camera className="w-3 h-3" /> : <CameraOff className="w-3 h-3" />}
                      Cam
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleScreen()}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        screenActive
                          ? 'bg-[#292218] border-[#D4A373]/50 text-[#D4A373]'
                          : 'bg-[#1A1E28] border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC]'
                      }`}
                    >
                      {screenActive ? <Monitor className="w-3 h-3" /> : <MonitorOff className="w-3 h-3" />}
                      Screen
                    </button>

                    {!telemetry?.wallets?.length && (
                      <button
                        type="button"
                        disabled={connectingWallets}
                        onClick={() => void handleConnectBrowserWallet()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D4A373] text-[#0B0D11] font-semibold hover:bg-[#dfb387] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        {connectingWallets ? 'Connecting...' : 'Connect'}
                      </button>
                    )}

                    <button
                      type="button"
                      aria-expanded={compoundingTrayOpen}
                      onClick={() => {
                        if (compoundingTrayOpen && trayTab === 'tiles') {
                          setCompoundingTrayOpen(false);
                        } else {
                          setTrayTab('tiles');
                          setCompoundingTrayOpen(true);
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        compoundingTrayOpen && trayTab === 'tiles'
                          ? 'bg-[#292218] border-[#D4A373]/50 text-[#D4A373]'
                          : trustPolicy?.mode === 'trust-mesh-auto'
                            ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                            : 'bg-[#1A1E28] border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC]'
                      }`}
                    >
                      {telemetry?.totalLiquidUsd !== null && telemetry?.totalLiquidUsd !== undefined
                        ? `$${telemetry.totalLiquidUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} · Trust (${telemetry.wallets.length})`
                        : 'Balances & Trust'}
                    </button>

                    <button
                      type="button"
                      aria-expanded={compoundingTrayOpen}
                      onClick={() => {
                        if (compoundingTrayOpen && trayTab === 'github') {
                          setCompoundingTrayOpen(false);
                        } else {
                          setTrayTab('github');
                          setCompoundingTrayOpen(true);
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        compoundingTrayOpen && trayTab === 'github'
                          ? 'bg-[#292218] border-[#D4A373]/50 text-[#D4A373]'
                          : githubAuth?.connected
                            ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                            : 'bg-[#1A1E28] border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC]'
                      }`}
                    >
                      {githubAuth?.connected && githubAuth.user
                        ? `GitHub · @${githubAuth.user.login}`
                        : knowledge
                          ? `GitHub (${knowledge.repoFilePaths.length + knowledge.appFilePaths.length})`
                          : 'GitHub & Files'}
                    </button>

                    <button
                      type="button"
                      aria-expanded={compoundingTrayOpen}
                      onClick={() => setCompoundingTrayOpen((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        compoundingTrayOpen ||
                        intents.some(
                          (i) => i.status === 'PENDING_USER_APPROVAL' || i.status === 'VERIFYING_TRUST',
                        )
                          ? 'bg-[#292218] border-[#D4A373]/50 text-[#D4A373]'
                          : 'bg-[#1A1E28] border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC]'
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      {intents.some((i) => i.status === 'VERIFYING_TRUST')
                        ? `Verifying (${intents.filter((i) => i.status === 'VERIFYING_TRUST').length})`
                        : intents.some((i) => i.status === 'PENDING_USER_APPROVAL')
                          ? `Trade (${intents.filter((i) => i.status === 'PENDING_USER_APPROVAL').length})`
                          : 'Trade & Yield'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center p-0.5 bg-[#1A1E28] border border-white/10 rounded-md">
                      {(
                        [
                          { id: 'broadcast', label: 'Portrait' },
                          { id: '3d', label: '3D Rig' },
                        ] as const
                      ).map((modeOpt) => (
                        <button
                          key={modeOpt.id}
                          type="button"
                          onClick={() => setVisualMode(modeOpt.id)}
                          className={`px-2 py-0.5 rounded text-[11px] transition-colors whitespace-nowrap ${
                            visualMode === modeOpt.id
                              ? 'bg-[#282E3D] text-[#F3F1EC]'
                              : 'text-[#9BA1AC] hover:text-[#F3F1EC]'
                          }`}
                        >
                          {modeOpt.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center p-0.5 bg-[#1A1E28] border border-white/10 rounded-md">
                      {(['portrait', 'full'] as const).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setFraming(preset);
                            if (preset === 'full') setVisualMode('3d');
                          }}
                          className={`px-2 py-0.5 rounded text-[11px] transition-colors whitespace-nowrap ${
                            framing === preset && visualMode === '3d'
                              ? 'bg-[#282E3D] text-[#F3F1EC]'
                              : 'text-[#9BA1AC] hover:text-[#F3F1EC]'
                          }`}
                        >
                          {preset === 'portrait' ? 'Close Up' : 'Full Body'}
                        </button>
                      ))}
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".vrm,.glb"
                      onChange={handleModelUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (customModelLabel) {
                          stageControllerRef.current?.resetToStudioHuman();
                          setCustomModelLabel(null);
                        } else {
                          fileInputRef.current?.click();
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1A1E28] border border-white/10 text-[#C7CCD6] hover:text-[#F3F1EC] whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3 h-3" />
                      {customModelLabel ? 'Studio Rig' : 'VRM/GLB'}
                    </button>
                  </div>
                </div>
              </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {floatingMode ? (
              <Unified7Workspace
                unified7={unified7}
                memoryTurns={memoryTurns}
                memoryFacts={memoryFacts}
                learnedSkills={learnedSkills}
                intents={intents}
                telemetry={telemetry}
                trustPolicy={trustPolicy}
                rolling24hUsedUsd={rolling24hUsedUsd}
                rollingSummary={rollingSummary}
                sessionId={sessionId}
                encryptionMode={encryptionMode}
                onSessionChange={(id) => setSessionId(id || 'principal-studio-1')}
                onClearMemory={() => void handleClearMemory()}
                onPinFact={(text, cat) => void handleSaveFact(text, cat)}
                onRemoveFact={(fid) => void handleRemoveFact(fid)}
                onTeachSkill={handleTeachSkill}
                onRemoveSkill={handleRemoveSkill}
                onRunSkill={handleRunSkill}
                onAskAgent={(prompt) => void sendPrompt(prompt)}
                onProposeIntent={handleProposeIntent}
                onAuthorizeIntent={handleAuthorizeIntent}
                onRejectIntent={handleRejectIntent}
                onRefreshTelemetry={handleRefreshTelemetry}
                onAddWallet={handleAddWallet}
                onRemoveWallet={handleRemoveWallet}
                onConnectBrowserWallet={handleConnectBrowserWallet}
                onUpdateTrustPolicy={handleUpdateTrustPolicy}
                githubAuth={githubAuth}
                knowledge={knowledge}
                memoryRevision={memoryRevision}
                connectingWallets={connectingWallets}
                onRefreshGitHubAuth={loadGitHubAuth}
                onSyncKnowledge={handleSyncKnowledge}
              />
            ) : activeTab === 'capabilities' ? (
              <CapabilitiesView unified7={unified7} />
            ) : activeTab === 'architecture' ? (
              <ArchitectureView sbom={sbom} artifacts={artifacts} />
            ) : (
              <ReadinessView
                hardware={hardware}
                tierOverride={tierOverride}
                onTierChange={setTierOverride}
                unified7={unified7}
                healthStatus={healthStatus}
                onRefresh={() => {
                  void loadMetadata();
                  void loadGitHubAuth();
                  void handleSyncKnowledge(knowledge?.repoFullName);
                }}
                sessionId={sessionId}
                githubAuth={githubAuth}
                knowledge={knowledge}
                memoryRevision={memoryRevision}
                onRefreshGitHubAuth={loadGitHubAuth}
                onSyncKnowledge={handleSyncKnowledge}
                onAskAvery={(prompt) => void sendPrompt(prompt)}
                onConnectWallets={handleConnectBrowserWallet}
                connectingWallets={connectingWallets}
              />
            )}

            {/* Floating Bottom-Right 3D Assistant Widget */}
            {floatingMode && (
              <aside
                aria-label="Floating Avery Assistant"
                className="fixed bottom-3 right-3 z-40 w-[min(272px,calc(100vw-24px))] border border-white/15 rounded-xl bg-[#12151C] shadow-2xl overflow-hidden"
              >
                <div className="h-[175px] sm:h-[220px] w-full relative">
                  {visualMode === 'broadcast' ? (
                    <AveryBroadcastPortrait
                      mode={avatarMode}
                      audioLevel={audioLevel}
                      activeWord={activeWord}
                      spectral={spectral}
                      hardware={hardware}
                      compact
                      onInteract={handlePortraitInteract}
                    />
                  ) : (
                    <AveryStage3D
                      mode={avatarMode}
                      framing="portrait"
                      audioLevel={audioLevel}
                      activeWord={activeWord}
                      spectral={spectral}
                      hardware={hardware}
                    />
                  )}
                </div>
                <div className="p-3.5 space-y-2.5 border-t border-white/10">
                  <p className="text-xs text-[#F3F1EC] line-clamp-2">
                    {lastAveryTurn?.text || 'Avery floating assistant ready.'}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleMic()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border whitespace-nowrap ${
                        micActive
                          ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                          : 'bg-[#1A1E28] border-white/10 text-[#C7CCD6]'
                      }`}
                    >
                      {micActive ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                      {micActive ? 'Listening' : 'Speak'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFloatingMode(false);
                        setActiveTab('stage');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#D4A373] text-[#0B0D11] font-medium rounded-lg whitespace-nowrap"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      Full Stage
                    </button>
                  </div>
                </div>
              </aside>
            )}
          </>
        )}
      </main>
    </div>
  );
}
