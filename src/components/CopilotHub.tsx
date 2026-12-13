import { createPortal } from 'react-dom';
import React, { useEffect, useRef, useState } from 'react';
import {
  Bot, Check, ChevronRight, CircleStop, Headphones, LoaderCircle, Mic, MicOff,
  Send, ShieldAlert, ShieldCheck, Sparkles, Trash2, Volume2, VolumeX
} from 'lucide-react';
import { Coin, Holding, Transaction } from '../types';
import { buildApiUrl } from '../lib/api-client';
import { resolveVoiceNavigation } from '../lib/voice-navigation';
import { AssistantAvatar, type AssistantAvatarMode } from './AssistantAvatar';

interface CopilotHubProps {
  coins: Coin[];
  holdings: Holding[];
  usdBalance: number;
  transactions: Transaction[];
  onUpdateHoldings?: (holdings: Holding[]) => void;
  onUpdateUsdBalance?: (balance: number) => void;
  onAddTransaction?: (tx: Transaction) => void;
  showToast: (message: string, type: 'success' | 'info' | 'error') => void;
  onNavigateTab: (tab: string) => void;
  onFloatChange?: (floating: boolean) => void;
  workspaceVisible?: boolean;
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export function buildAveryRequest(message: string, messages: ChatEntry[], remember: boolean) {
  const history = messages.filter(entry => /^(user|assistant|saved)-/.test(entry.id))
    .slice(-6).map(({role, content}) => ({role, content}));
  return { message, history, ...(remember ? { remember: true } : {}) };
}

export function parseAveryTurns(raw: unknown): ChatEntry[] {
  if (!Array.isArray(raw)) throw new Error('Malformed memory response');
  return raw.slice(-6).flatMap((turn, i): ChatEntry[] => {
    if (typeof turn?.message !== 'string' || typeof turn?.reply !== 'string') throw new Error('Malformed turn');
    return [{ id: 'saved-q-' + i, role: 'user', content: turn.message },
      { id: 'saved-a-' + i, role: 'assistant', content: turn.reply }];
  });
}

interface TrustGrant {
  capabilities?: string[];
  state?: string;
  expiresAt?: string;
}

interface VoiceRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const STARTER_PROMPTS = [
  'Explain how to review a portfolio without making a trade',
  'What should I verify before a crypto transfer?',
  'Summarize crypto market risk in plain language',
  'How does MFA protect my UNIFIED7 account?'
];

export function chooseAssistantVoice(voices: SpeechSynthesisVoice[], preferredName: string): SpeechSynthesisVoice | undefined {
  const femaleEnglish = voices.filter(voice => /^en\b/i.test(voice.lang)
    && /\b(female|samantha|ava|serena|zira|jenny|aria|libby|sonia|susan|moira|karen|hazel)\b/i.test(voice.name));
  return voices.find((voice) => voice.name === preferredName)
    ?? femaleEnglish.find(voice => /\b(natural|neural|premium|enhanced)\b/i.test(voice.name))
    ?? femaleEnglish[0]
    ?? voices.find((voice) => /female|samantha|ava\b|serena|zira|jenny|aria|libby|sonia/i.test(voice.name))
    ?? voices.find((voice) => /^en\b/i.test(voice.lang))
    ?? voices.find((voice) => voice.default)
    ?? voices[0];
}

export function isActiveGrant(grant: TrustGrant, now: number): boolean {
  return grant.state === 'ACTIVE' && typeof grant.expiresAt === 'string' && Date.parse(grant.expiresAt) > now;
}

export default function CopilotHub({
  transactions,
  showToast,
  onNavigateTab,
  onFloatChange,
  workspaceVisible = true
}: CopilotHubProps) {
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Hi, I’m Avery, UNIFIED7’s AI guide. I can answer general questions and open supported areas of your workspace. I can’t submit financial transactions or change account settings.'
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('Voice is off until you enable it.');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceName, setSelectedVoiceName] = useState('');
  const [activeSpeechId, setActiveSpeechId] = useState<string | null>(null);
  const [spokenWord, setSpokenWord] = useState('');
  const [speechPulse, setSpeechPulse] = useState(0);
  const [trustStatus, setTrustStatus] = useState<'loading' | 'ready' | 'mfa-required' | 'unavailable'>('loading');
  const [activeCapabilities, setActiveCapabilities] = useState<string[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<VoiceRecognition | null>(null);

  const [layout, setLayout] = useState<'integrated' | 'floating' | 'full'>('integrated');
  const [continuous, setContinuous] = useState(false);
  const [remember, setRemember] = useState(false);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const request = useRef<AbortController | null>(null);
  const memoryRequest = useRef<AbortController | null>(null);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const useVoice = useRef(false);
  const inConversation = useRef(false);
  const nextListen = useRef<() => void>(() => {});
  const latestVoice = useRef('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const box = endRef.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages, loading]);

  useEffect(() => {
    if (!('speechSynthesis' in window)) {
      setVoiceStatus('Spoken replies are not supported in this browser.');
      return;
    }
    const synthesis = window.speechSynthesis;
    const updateVoices = () => setVoices(synthesis.getVoices());
    const previousHandler = synthesis.onvoiceschanged;
    updateVoices();
    synthesis.onvoiceschanged = updateVoices;
    return () => {
      if (synthesis.onvoiceschanged === updateVoices) synthesis.onvoiceschanged = previousHandler;
      synthesis.cancel();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let pending = false;
    let refresh: number | undefined;
    const loadTrustGrants = async () => {
      if (pending || !active || document.hidden) return;
      pending = true;
      window.clearTimeout(refresh);
      setTrustStatus('loading');
      setActiveCapabilities([]);
      let delay = 60000;
      try {
        const response = await fetch(buildApiUrl('/api/v1/trust/grants'), {
          credentials: 'include',
          cache: 'no-store'
        });
        if (!active) return;
        if (response.status === 401 || response.status === 403) {
          setTrustStatus('mfa-required');
          return;
        }
        if (!response.ok) {
          setTrustStatus('unavailable');
          return;
        }
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { grants?: unknown }).grants)) {
          throw new Error('Invalid Trust Mesh grant response.');
        }
        if (!active) return;
        const grants = (payload as { grants: TrustGrant[] }).grants;
        const now = Date.now();
        for (const grant of grants) {
          if (isActiveGrant(grant, now)) delay = Math.min(delay, Date.parse(grant.expiresAt!) - now);
        }
        const capabilities = grants
          .filter((grant) => isActiveGrant(grant, now))
          .flatMap((grant) => Array.isArray(grant.capabilities) ? grant.capabilities : [])
          .filter((capability): capability is string => typeof capability === 'string');
        setActiveCapabilities([...new Set(capabilities)]);
        setTrustStatus('ready');
      } catch {
        if (active) setTrustStatus('unavailable');
      } finally {
        pending = false;
        if (active) refresh = window.setTimeout(loadTrustGrants, delay);
      }
    };
    void loadTrustGrants();
    document.addEventListener('visibilitychange', loadTrustGrants);
    return () => {
      active = false;
      window.clearTimeout(refresh);
      document.removeEventListener('visibilitychange', loadTrustGrants);
    };
  }, []);

  const cancelMic = () => {
    const current = recognitionRef.current;
    recognitionRef.current = null;
    current?.abort();
    setListening(false);
  };

  const stopSpeaking = () => {
    const current = speech.current;
    speech.current = null;
    if (current) window.speechSynthesis.cancel();
    setSpokenWord('');
    setActiveSpeechId(null);
    setVoiceStatus('Speech playback stopped.');
  };

  const stopReply = () => {
    request.current?.abort();
    request.current = null;
    setLoading(false);
  };

  const endVoice = () => {
    inConversation.current = false;
    setContinuous(false);
    cancelMic();
    stopSpeaking();
    setVoiceStatus('Microphone and playback stopped.');
  };

  useEffect(() => {
    const quiet = () => {
      if (document.hidden) { endVoice(); stopReply(); }
    };
    document.addEventListener('visibilitychange', quiet);
    return () => {
      document.removeEventListener('visibilitychange', quiet);
      request.current?.abort();
      memoryRequest.current?.abort();
      const mic = recognitionRef.current;
      recognitionRef.current = null;
      mic?.abort();
      const pendingSpeech = speech.current;
      speech.current = null;
      inConversation.current = false;
      if (pendingSpeech) window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    if (!workspaceVisible) { endVoice(); stopReply(); }
    else if (layout === 'floating') { setLayout('integrated'); onFloatChange?.(false); }
  }, [workspaceVisible]);

  useEffect(() => {
    if (layout === 'full') dialog.current?.showModal();
  }, [layout]);

  const switchMode = (mode: typeof layout) => {
    if (mode !== 'floating' && !workspaceVisible) onNavigateTab('copilot');
    setLayout(mode);
    onFloatChange?.(mode === 'floating');
  };

  const changeMemory = async (erase = false) => {
    if (memoryRequest.current || request.current) return;
    endVoice();
    setConfirmErase(false);
    if (remember && !erase) {
      setRemember(false);
      setMessages(current => current.filter(m => !m.id.startsWith('saved-')));
      return;
    }
    const gate = new AbortController();
    memoryRequest.current = gate;
    setMemoryBusy(true);
    try {
      const response = await fetch(buildApiUrl('/api/v1/ai/memory'), {
        method: erase ? 'DELETE' : 'GET', cache: 'no-store', credentials: 'include', signal: gate.signal
      });
      if (!response.ok) throw new Error();
      const turns = erase ? [] : parseAveryTurns((await response.json()).turns);
      if (gate.signal.aborted) return;
      setRemember(!erase);
      setMessages(current => erase ? current.slice(0, 1) : [current[0], ...turns, ...current.slice(1)]);
      if (erase) {
        setInput('');
        setTranscript('');
        showToast('Saved conversations deleted.', 'success');
      }
    } catch {
      if (!gate.signal.aborted) showToast('Memory request failed. Check sign-in and MFA.', 'error');
    } finally {
      if (!gate.signal.aborted) {
        memoryRequest.current = null;
        setMemoryBusy(false);
      }
    }
  };

  const speakMessage = (id: string, text: string) => {
    if (!('speechSynthesis' in window)) {
      endVoice();
      setVoiceStatus('Spoken replies are not supported in this browser.');
      showToast('Spoken replies are not supported in this browser.', 'error');
      return;
    }
    cancelMic();
    stopSpeaking();
    const synthesis = window.speechSynthesis;
    const voice = chooseAssistantVoice(synthesis.getVoices(), latestVoice.current);
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 1800));
    speech.current = utterance;
    setActiveSpeechId(id);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? 'en-US';
    utterance.rate = 0.96;
    utterance.pitch = 1.04;
    utterance.onstart = () => {
      if (speech.current === utterance) setVoiceStatus('Speaking with ' + (voice?.name ?? 'the device voice') + '.');
    };
    utterance.onboundary = event => {
      if (speech.current !== utterance || event.name === 'sentence') return;
      const word = /^en\b/i.test(utterance.lang)
        ? utterance.text.slice(event.charIndex).match(/^[a-z]+\b/i)?.[0] : '';
      setSpokenWord(word ?? '');
      setSpeechPulse(pulse => pulse + 1);
    };
    utterance.onend = () => {
      if (speech.current !== utterance) return;
      speech.current = null;
      setSpokenWord('');
      setActiveSpeechId(null);
      setVoiceStatus('Playback finished.');
    };
    const failed = () => {
      if (speech.current !== utterance) return;
      endVoice();
      setVoiceStatus('Playback unavailable. Read the reply below.');
    };
    utterance.onerror = failed;
    try { synthesis.speak(utterance); } catch { failed(); }
  };

  const sendMessage = async (text = input) => {
    const message = text.trim();
    if (!message || request.current || memoryRequest.current) return;
    if (speech.current) stopSpeaking();
    if (recognitionRef.current) cancelMic();

    const userEntry: ChatEntry = { id: `user-${Date.now()}`, role: 'user', content: message };
    const nextMessages = [...messages, userEntry];
    setMessages(nextMessages);
    setInput('');

    const navigationTab = resolveVoiceNavigation(message);
    if (navigationTab) {
      const assistantEntry = {
        id: `navigation-${Date.now()}`,
        role: 'assistant' as const,
        content: 'Opening that area of your UNIFIED7 workspace. This navigation does not authorize or perform a financial action.'
      };
      setMessages([...nextMessages, assistantEntry]);
      endVoice();
      onNavigateTab(navigationTab);
      return;
    }

    const gate = new AbortController();
    request.current = gate;
    setLoading(true);
    try {
      const response = await fetch(buildApiUrl('/api/v1/ai/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: gate.signal,
        body: JSON.stringify(buildAveryRequest(message, messages, remember))
      });
      const data = await response.json();
      if (gate.signal.aborted) return;
      if (!response.ok || data?.success !== true || typeof data?.reply !== 'string' || !data.reply.trim()) {
        if (data?.error === 'AVERY_MEMORY_UNAVAILABLE') {
          throw new Error('Saved history is unavailable. Turn off memory to continue without saving.');
        }
        throw new Error(data?.error === 'MFA_REQUIRED'
          ? 'MFA verification is required to use the protected AI service.'
          : data?.error === 'UNAUTHORIZED_ACCESS'
            ? 'Sign in is required to use the protected AI service.'
            : 'The configured AI provider is unavailable.');
      }

      const assistantEntry: ChatEntry = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: data.reply.trim()
      };
      if (remember && data.memorySaved !== true) {
        showToast('Avery replied, but this turn was not saved. Reload saved history before continuing.', 'info');
      }
      setMessages((current) => [...current, assistantEntry]);
      if ((useVoice.current || inConversation.current) && !document.hidden) speakMessage(assistantEntry.id, assistantEntry.content);
    } catch (error) {
      if (gate.signal.aborted) return;
      endVoice();
      const detail = error instanceof Error ? error.message : 'The configured AI provider is unavailable.';
      showToast(detail, 'error');
      setMessages((current) => [
        ...current,
        { id: `unavailable-${Date.now()}`, role: 'assistant', content: `${detail} No response or action was generated.` }
      ]);
    } finally {
      if (request.current === gate && !gate.signal.aborted) {
        request.current = null;
        setLoading(false);
      }
    }
  };

  const startListening = () => {
    if (memoryRequest.current || recognitionRef.current || document.hidden) return;
    stopReply();
    stopSpeaking();
    const speechWindow = window as Window & {
      SpeechRecognition?: new () => VoiceRecognition;
      webkitSpeechRecognition?: new () => VoiceRecognition;
    };
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      endVoice();
      setVoiceStatus('Microphone input is not supported by this browser.');
      showToast('Browser speech recognition is unavailable.', 'error');
      return;
    }

    let recognition: VoiceRecognition;
    try { recognition = new Recognition(); } catch { endVoice(); return; }
    setListening(true);
    recognitionRef.current = recognition;
    recognition.lang = navigator.language.startsWith('en-CA') ? 'en-CA' : 'en-US';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onstart = () => {
      if (recognitionRef.current !== recognition) return;
      setListening(true);
      setTranscript('');
      setVoiceStatus('Listening. Only supported page navigation is treated as an action.');
    };
    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition) return;
      const result = event.results[event.results.length - 1];
      const spoken = result?.[0]?.transcript?.trim() ?? '';
      setTranscript(spoken);
      if (spoken && result?.isFinal) {
        if (/^(stop listening|end conversation|stop avery)[.!?]*$/i.test(spoken)) { endVoice(); return; }
        void sendMessage(spoken);
      }
    };
    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition) return;
      endVoice();
      const message = event.error === 'not-allowed'
        ? 'Microphone access was denied. No audio was processed.'
        : 'Microphone recognition failed. No command was processed.';
      setVoiceStatus(message);
      showToast(message, 'error');
    };
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      endVoice();
      setVoiceStatus('Listening ended. Tap the microphone to start again.');
    };
    try {
      recognition.start();
    } catch {
      endVoice();
      setVoiceStatus('Microphone recognition could not start. No command was processed.');
      showToast('Microphone recognition could not start.', 'error');
    }
  };

  // One recognition session per turn keeps synthesized speech out of the microphone.
  nextListen.current = startListening;
  useEffect(() => {
    if (!continuous || listening || loading || activeSpeechId || memoryBusy) return;
    const timer = window.setTimeout(() => {
      if (inConversation.current && !speech.current && !request.current) nextListen.current();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [continuous, listening, loading, activeSpeechId, memoryBusy]);

  const clearConversation = () => {
    endVoice();
    stopReply();
    setTranscript('');
    setInput('');
    setMessages([{
      id: 'welcome',
      role: 'assistant',
      content: 'This view is clear. Use Delete saved turns to remove stored conversations.'
    }]);
  };

  const avatarMode: AssistantAvatarMode = listening
    ? 'listening'
    : loading
      ? 'thinking'
      : activeSpeechId
        ? 'speaking'
        : 'idle';

  const trustSummary = trustStatus === 'ready'
    ? activeCapabilities.length > 0
      ? `${activeCapabilities.length} active permission${activeCapabilities.length === 1 ? '' : 's'}`
      : 'No active grants'
    : trustStatus === 'mfa-required'
      ? 'Sign in and verify MFA'
      : trustStatus === 'loading'
        ? 'Checking grants'
        : 'Grant service unavailable';

  const compact = layout === 'floating';
  const content = (
    <div className="u7-copilot-page animate-fade-in pb-16">
      <div role="group" aria-label="Avery display" className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900 px-3 py-2 mb-3 text-xs">
        {(['integrated','floating','full'] as const).map(mode => (
          <button type="button" key={mode} aria-pressed={layout === mode} onClick={() => switchMode(mode)}
            className={layout === mode ? 'rounded-lg px-3 py-2 bg-cyan-200 text-slate-950' : 'rounded-lg px-3 py-2 text-white hover:bg-slate-700'}>
            {mode === 'full' ? 'Full screen' : mode === 'floating' ? 'Float' : 'In workspace'}
          </button>
        ))}
        {compact && <button type="button" className="ml-auto p-2" onClick={() => {endVoice(); stopReply(); setLayout('integrated'); onFloatChange?.(false);}}>Close</button>}
      </div>
      <section className="u7-assistant-hero" style={compact ? {gridTemplateColumns: "1fr", padding: 16, gap: 8} : undefined}>
        <div className="u7-assistant-hero__glow" aria-hidden="true" />
        <div className="u7-assistant-hero__portrait" style={compact ? {width: 94, margin: "auto"} : undefined}>
          <AssistantAvatar mode={avatarMode} speechPulse={speechPulse} spokenWord={spokenWord} />
        </div>
        <div className="u7-assistant-hero__content">
          <div className="u7-assistant-kicker"><Sparkles size={14} /> UNIFIED7 INTELLIGENCE</div>
          <div className="u7-assistant-name-row">
            <h1>Avery</h1>
              <span className="u7-assistant-ai-badge">AI · locally animated portrait</span>
          </div>
          <p className="u7-assistant-intro" hidden={compact}>
              A voice-enabled guide for learning and navigating your workspace. Browser speech services may process your voice. The portrait animates on this device. Voice commands can open pages but cannot authorize payments.
          </p>
          <div className="u7-assistant-status-row" aria-live="polite">
            <span className={`u7-assistant-status-dot u7-assistant-status-dot--${avatarMode}`} />
            <span>{listening ? 'Listening' : loading ? 'Preparing a response' : activeSpeechId ? 'Speaking' : 'Ready when you are'}</span>
            <span className="u7-assistant-status-divider" />
            <span>{transactions.length.toLocaleString()} local transaction records</span>
          </div>
          <div className="u7-assistant-controls">
            <button type="button" className="u7-assistant-button u7-assistant-button--primary" disabled={memoryBusy} onClick={listening ? endVoice : startListening} aria-pressed={listening}>
              {listening ? <MicOff size={17} /> : <Mic size={17} />}
              {listening ? 'Stop listening' : activeSpeechId || loading ? 'Interrupt and talk' : 'Talk to Avery'}
            </button>
            <button type="button" aria-pressed={continuous} disabled={memoryBusy}
              className="u7-assistant-button u7-assistant-button--glass"
              onClick={() => {
                if (continuous) { endVoice(); return; }
                inConversation.current = true;
                setContinuous(true);
                startListening();
              }}>
              {continuous ? 'End conversation' : 'Start voice conversation'}
            </button>
            {loading && <button type="button" className="u7-assistant-button u7-assistant-button--glass" onClick={() => {stopReply(); endVoice();}}>Stop reply</button>}
            <button
              type="button"
              disabled={continuous}
              className="u7-assistant-button u7-assistant-button--glass"
              onClick={() => {
                if (!('speechSynthesis' in window)) {
                  setVoiceStatus('Spoken replies are not supported by this browser.');
                  showToast('Spoken replies are not supported by this browser.', 'error');
                  return;
                }
                if (voiceEnabled) {
                  stopSpeaking();
                  useVoice.current = false;
                  setVoiceEnabled(false);
                  setVoiceStatus('Spoken replies turned off.');
                  return;
                }
                useVoice.current = true;
                setVoiceEnabled(true);
                setVoiceStatus('Spoken replies enabled for new responses.');
              }}
              aria-pressed={continuous || voiceEnabled}
            >
              {continuous || voiceEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
              {continuous || voiceEnabled ? 'Voice replies on' : 'Enable voice replies'}
            </button>
            {activeSpeechId && (
              <button type="button" className="u7-assistant-button u7-assistant-button--glass" onClick={stopSpeaking}>
                <CircleStop size={17} /> Stop voice
              </button>
            )}
          </div>
          {voices.length > 0 && (
            <label className="u7-assistant-voice-select">
              <Headphones size={14} />
              <span>Spoken voice</span>
              <select value={selectedVoiceName} onChange={(event) => {latestVoice.current = event.target.value; setSelectedVoiceName(event.target.value);}} aria-label="Choose a spoken voice">
                <option value="">Preferred English voice</option>
                {voices.map((voice) => (
                  <option key={`${voice.name}-${voice.lang}`} value={voice.name}>{voice.name} · {voice.lang}</option>
                ))}
              </select>
            </label>
          )}
          <p className="u7-assistant-voice-status">Voice conversation speaks replies and reopens the microphone after each turn. Tap Interrupt to talk over a reply or say “Stop listening” while listening.</p>
          <p className="u7-assistant-voice-status" aria-live="polite">{voiceStatus}</p>
        </div>
      </section>

      <div className="u7-assistant-grid" style={compact ? {gridTemplateColumns: '1fr'} : undefined}>
        <section className="u7-assistant-conversation" aria-label="Assistant conversation">
          <div className="u7-assistant-section-heading">
            <div>
              <span className="u7-assistant-eyebrow">TEXT AND VOICE</span>
              <h2>Talk or type</h2>
            </div>
            <button type="button" className="u7-assistant-icon-button" onClick={clearConversation} disabled={memoryBusy} title="Clear this view" aria-label="Clear this view">
              <Trash2 size={17} />
            </button>
          </div>

          <div className="flex flex-wrap gap-3 items-center px-5 py-3 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={loading || memoryBusy} checked={remember} onChange={() => void changeMemory()} />
              Remember new turns and load saved history
            </label>
            <button type="button" disabled={loading || memoryBusy} className="underline" onClick={() => confirmErase ? void changeMemory(true) : setConfirmErase(true)}>
              {confirmErase ? 'Confirm deletion of saved turns' : 'Delete saved turns'}
            </button>
            {confirmErase && <button type="button" onClick={() => setConfirmErase(false)}>Cancel</button>}
            {memoryBusy && <span role="status">Updating saved history…</span>}
          </div>
          <div className="u7-assistant-messages" aria-live="polite" aria-relevant="additions text">
            {messages.map((entry) => (
              <div key={entry.id} className={`u7-assistant-message u7-assistant-message--${entry.role}`}>
                {entry.role === 'assistant' && (
                  <span className="u7-assistant-message-avatar"><Bot size={16} aria-hidden="true" /></span>
                )}
                <div className="u7-assistant-message-content">
                  <p>{entry.content}</p>
                  {entry.role === 'assistant' && (
                    <button
                      type="button"
                      className="u7-assistant-speak-button"
                      onClick={() => activeSpeechId === entry.id ? stopSpeaking() : speakMessage(entry.id, entry.content)}
                      aria-label={activeSpeechId === entry.id ? 'Stop speaking this response' : 'Speak this response'}
                    >
                      {activeSpeechId === entry.id ? <CircleStop size={14} /> : <Volume2 size={14} />}
                      {activeSpeechId === entry.id ? 'Stop' : 'Listen'}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="u7-assistant-thinking" role="status">
                <LoaderCircle size={16} className="u7-spin" />
                Waiting for a verified provider response
              </div>
            )}
            <div ref={endRef} />
          </div>

          {transcript && <p className="u7-assistant-transcript" aria-live="polite">Heard: “{transcript}”</p>}
          <div className="u7-assistant-prompts" aria-label="Suggested questions">
            {STARTER_PROMPTS.map((prompt) => (
              <button key={prompt} type="button" onClick={() => void sendMessage(prompt)} disabled={loading || memoryBusy}>
                {prompt}
              </button>
            ))}
          </div>
          <form onSubmit={(event) => { event.preventDefault(); void sendMessage(); }} className="u7-assistant-composer">
            <input
              value={input} maxLength={4000}
              onChange={(event) => {
                setInput(event.target.value);
                setTranscript('');
              }}
              placeholder="Ask a question or say “open portfolio”…"
              aria-label="Message Avery"
              autoComplete="off"
            />
            <button type="button" className="u7-assistant-mic-button" disabled={memoryBusy} onClick={listening ? endVoice : startListening} aria-label={listening ? 'Stop microphone' : 'Start microphone'}>
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
            <button type="submit" className="u7-assistant-send-button" disabled={!input.trim() || loading || memoryBusy} aria-label="Send message">
              <Send size={17} />
            </button>
          </form>
          <p className="u7-assistant-disclaimer">
            Informational only. Financial actions, account changes, and transaction approvals are never performed from chat or voice.
          </p>
        </section>

        <aside className="u7-assistant-side">
          <section className="u7-assistant-trust-card">
            <div className="u7-assistant-side-title">
              <span className="u7-assistant-side-icon"><ShieldCheck size={18} /></span>
              <div><h2>Trust Mesh permissions</h2><p>{trustSummary}</p></div>
            </div>
            {trustStatus === 'ready' && activeCapabilities.length > 0 && (
              <div className="u7-assistant-capabilities">
                {activeCapabilities.map((capability) => <span key={capability}><Check size={12} /> {capability}</span>)}
              </div>
            )}
            <div className="u7-assistant-notice">
              <ShieldAlert size={17} />
              <p>Permission grants alone do not enable AI transactions. This runtime has no registered assistant execution adapter, so money movement stays disabled.</p>
            </div>
            {trustStatus !== 'ready' && (
              <p className="u7-assistant-trust-help">
                {trustStatus === 'mfa-required'
                  ? 'Sign in and verify MFA to view your active Trust Mesh permissions.'
                  : trustStatus === 'unavailable'
                    ? 'Permission status could not be verified. No assistant action is authorized.'
                    : 'Checking the server-owned permission list…'}
              </p>
            )}
            <button type="button" className="u7-assistant-manage-link" onClick={() => { endVoice(); stopReply(); onNavigateTab('api'); }}>
              Review security permissions <ChevronRight size={15} />
            </button>
          </section>

          <section className="u7-assistant-trust-card">
            <div className="u7-assistant-side-title">
              <span className="u7-assistant-side-icon u7-assistant-side-icon--blue"><Sparkles size={18} /></span>
              <div><h2>Supported workspace actions</h2><p>Explicit page navigation only</p></div>
            </div>
            <div className="u7-assistant-navigation-actions">
              {[
                ['Open portfolio', 'open portfolio'],
                ['Open transactions', 'open transactions'],
                ['Open banking', 'open banking'],
                ['Open trading', 'open trading'],
                ['Trust Mesh permissions', 'open security permissions']
              ].map(([label, command]) => (
                <button key={command} type="button" disabled={loading || memoryBusy} onClick={() => void sendMessage(command)}>
                  {label}<ChevronRight size={14} />
                </button>
              ))}
            </div>
          </section>

          <p className="u7-assistant-privacy-note">
            Microphone access starts when you choose voice input. Browser speech services may process audio. Turning memory off leaves saved turns intact until you delete them.
          </p>
        </aside>
      </div>
    </div>
  );

  if (layout === 'integrated') return content;
  if (compact) return createPortal(
    <aside aria-label="Floating Avery" className="fixed right-3 bottom-20 z-40 max-h-[76dvh] w-[min(26rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-3xl bg-slate-950 p-3 shadow-2xl">
      {content}
    </aside>, document.body
  );
  return createPortal(
    <dialog ref={dialog} aria-label="Avery full screen" onCancel={() => switchMode('integrated')}
      style={{ width:'100vw', height:'100dvh', maxWidth:'none', maxHeight:'none', margin:0, padding:'clamp(10px, 3vw, 36px)', background:'#080f1d', overflowY:'auto' }}>
      {content}
    </dialog>, document.body
  );
}
