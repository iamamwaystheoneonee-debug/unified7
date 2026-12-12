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
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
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

function chooseAssistantVoice(voices: SpeechSynthesisVoice[], preferredName: string): SpeechSynthesisVoice | undefined {
  return voices.find((voice) => voice.name === preferredName)
    ?? voices.find((voice) => /female|samantha|ava\b|serena|zira|jenny|aria|libby|sonia/i.test(voice.name));
}

function isActiveGrant(grant: TrustGrant, now: number): boolean {
  return grant.state === 'ACTIVE' && typeof grant.expiresAt === 'string' && Date.parse(grant.expiresAt) > now;
}

export default function CopilotHub({
  transactions,
  showToast,
  onNavigateTab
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
  const [speechPulse, setSpeechPulse] = useState(0);
  const [trustStatus, setTrustStatus] = useState<'loading' | 'ready' | 'mfa-required' | 'unavailable'>('loading');
  const [activeCapabilities, setActiveCapabilities] = useState<string[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<VoiceRecognition | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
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
    const loadTrustGrants = async () => {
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
        const grants = (payload as { grants: TrustGrant[] }).grants;
        const now = Date.now();
        const capabilities = grants
          .filter((grant) => isActiveGrant(grant, now))
          .flatMap((grant) => Array.isArray(grant.capabilities) ? grant.capabilities : [])
          .filter((capability): capability is string => typeof capability === 'string');
        setActiveCapabilities([...new Set(capabilities)]);
        setTrustStatus('ready');
      } catch {
        if (active) setTrustStatus('unavailable');
      }
    };
    void loadTrustGrants();
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    recognitionRef.current?.abort();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }, []);

  const speakMessage = (id: string, text: string) => {
    if (!('speechSynthesis' in window)) {
      setVoiceStatus('Spoken replies are not supported in this browser.');
      showToast('Spoken replies are not supported in this browser.', 'error');
      return;
    }
    const synthesis = window.speechSynthesis;
    synthesis.cancel();
    const voice = chooseAssistantVoice(synthesis.getVoices(), selectedVoiceName);
    if (!voice) {
      setVoiceStatus('No feminine voice is available yet. Choose an available voice from the selector.');
      showToast('Choose an available voice before playing this reply.', 'error');
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 1800));
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.96;
    utterance.pitch = 1.04;
    utterance.volume = 1;
    utterance.onstart = () => {
      setActiveSpeechId(id);
      setVoiceStatus(`Speaking with ${voice.name}.`);
    };
    utterance.onboundary = () => setSpeechPulse((pulse) => pulse + 1);
    utterance.onend = () => setActiveSpeechId(null);
    utterance.onerror = () => {
      setActiveSpeechId(null);
      setVoiceStatus('Speech playback stopped. No action was taken.');
      showToast('Speech playback failed.', 'error');
    };
    synthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setActiveSpeechId(null);
    setVoiceStatus('Speech playback stopped.');
  };

  const sendMessage = async (text = input) => {
    const message = text.trim();
    if (!message || loading) return;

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
      onNavigateTab(navigationTab);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(buildApiUrl('/api/v1/ai/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          message,
          history: nextMessages.map(({ role, content }) => ({ role, content }))
        })
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true || typeof data?.reply !== 'string' || !data.reply.trim()) {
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
      setMessages((current) => [...current, assistantEntry]);
      if (voiceEnabled) speakMessage(assistantEntry.id, assistantEntry.content);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'The configured AI provider is unavailable.';
      showToast(detail, 'error');
      setMessages((current) => [
        ...current,
        { id: `unavailable-${Date.now()}`, role: 'assistant', content: `${detail} No response or action was generated.` }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const startListening = () => {
    if (loading) return;
    stopSpeaking();
    const speechWindow = window as Window & {
      SpeechRecognition?: new () => VoiceRecognition;
      webkitSpeechRecognition?: new () => VoiceRecognition;
    };
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceStatus('Microphone input is not supported by this browser.');
      showToast('Browser speech recognition is unavailable.', 'error');
      return;
    }

    const recognition = new Recognition();
    recognitionRef.current = recognition;
    recognition.lang = navigator.language.startsWith('en-CA') ? 'en-CA' : 'en-US';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onstart = () => {
      setListening(true);
      setTranscript('');
      setVoiceStatus('Listening. Only supported page navigation is treated as an action.');
    };
    recognition.onresult = (event) => {
      const result = event.results[event.results.length - 1];
      const spoken = result?.[0]?.transcript?.trim() ?? '';
      setTranscript(spoken);
      if (spoken && result?.isFinal) void sendMessage(spoken);
    };
    recognition.onerror = (event) => {
      setListening(false);
      const message = event.error === 'not-allowed'
        ? 'Microphone access was denied. No audio was processed.'
        : 'Microphone recognition failed. No command was processed.';
      setVoiceStatus(message);
      showToast(message, 'error');
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    try {
      recognition.start();
    } catch {
      setListening(false);
      setVoiceStatus('Microphone recognition could not start. No command was processed.');
      showToast('Microphone recognition could not start.', 'error');
    }
  };

  const clearConversation = () => {
    stopSpeaking();
    setMessages([{
      id: 'welcome',
      role: 'assistant',
      content: 'Conversation cleared. I can answer general questions and navigate supported workspace areas; financial actions still require the normal approved flow.'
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

  return (
    <div className="u7-copilot-page animate-fade-in pb-16">
      <section className="u7-assistant-hero">
        <div className="u7-assistant-hero__glow" aria-hidden="true" />
        <div className="u7-assistant-hero__portrait">
          <AssistantAvatar mode={avatarMode} speechPulse={speechPulse} />
        </div>
        <div className="u7-assistant-hero__content">
          <div className="u7-assistant-kicker"><Sparkles size={14} /> UNIFIED7 INTELLIGENCE</div>
          <div className="u7-assistant-name-row">
            <h1>Avery</h1>
              <span className="u7-assistant-ai-badge">AI · locally animated portrait</span>
          </div>
          <p className="u7-assistant-intro">
              A voice-enabled guide for learning and navigating your workspace. Voice is opt-in and handled by browser speech services; the portrait animates locally, with no streaming avatar provider or camera input connected. No spoken command can authorize money movement.
          </p>
          <div className="u7-assistant-status-row" aria-live="polite">
            <span className={`u7-assistant-status-dot u7-assistant-status-dot--${avatarMode}`} />
            <span>{listening ? 'Listening' : loading ? 'Preparing a response' : activeSpeechId ? 'Speaking' : 'Ready when you are'}</span>
            <span className="u7-assistant-status-divider" />
            <span>{transactions.length.toLocaleString()} local transaction records</span>
          </div>
          <div className="u7-assistant-controls">
            <button type="button" className="u7-assistant-button u7-assistant-button--primary" onClick={listening ? () => recognitionRef.current?.stop() : startListening} aria-pressed={listening}>
              {listening ? <MicOff size={17} /> : <Mic size={17} />}
              {listening ? 'Stop listening' : 'Talk to Avery'}
            </button>
            <button
              type="button"
              className="u7-assistant-button u7-assistant-button--glass"
              onClick={() => {
                if (!('speechSynthesis' in window)) {
                  setVoiceStatus('Spoken replies are not supported by this browser.');
                  showToast('Spoken replies are not supported by this browser.', 'error');
                  return;
                }
                if (voiceEnabled) {
                  stopSpeaking();
                  setVoiceEnabled(false);
                  setVoiceStatus('Spoken replies turned off.');
                  return;
                }
                if (!chooseAssistantVoice(window.speechSynthesis.getVoices(), selectedVoiceName)) {
                  setVoiceStatus('No feminine voice is available yet. Choose an available voice from the selector.');
                  showToast('Choose an available voice before enabling spoken replies.', 'error');
                  return;
                }
                setVoiceEnabled(true);
                setVoiceStatus('Spoken replies enabled for new responses.');
              }}
              aria-pressed={voiceEnabled}
            >
              {voiceEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
              {voiceEnabled ? 'Voice replies on' : 'Enable voice replies'}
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
              <select value={selectedVoiceName} onChange={(event) => setSelectedVoiceName(event.target.value)} aria-label="Choose a spoken voice">
                <option value="">Preferred English voice</option>
                {voices.map((voice) => (
                  <option key={`${voice.name}-${voice.lang}`} value={voice.name}>{voice.name} · {voice.lang}</option>
                ))}
              </select>
            </label>
          )}
          <p className="u7-assistant-voice-status" aria-live="polite">{voiceStatus}</p>
        </div>
      </section>

      <div className="u7-assistant-grid">
        <section className="u7-assistant-conversation" aria-label="Assistant conversation">
          <div className="u7-assistant-section-heading">
            <div>
              <span className="u7-assistant-eyebrow">TEXT AND VOICE</span>
              <h2>Talk or type</h2>
            </div>
            <button type="button" className="u7-assistant-icon-button" onClick={clearConversation} title="Clear conversation" aria-label="Clear conversation">
              <Trash2 size={17} />
            </button>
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
              <button key={prompt} type="button" onClick={() => void sendMessage(prompt)} disabled={loading}>
                {prompt}
              </button>
            ))}
          </div>
          <form onSubmit={(event) => { event.preventDefault(); void sendMessage(); }} className="u7-assistant-composer">
            <input
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setTranscript('');
              }}
              placeholder="Ask a question or say “open portfolio”…"
              aria-label="Message Avery"
              autoComplete="off"
            />
            <button type="button" className="u7-assistant-mic-button" onClick={listening ? () => recognitionRef.current?.stop() : startListening} aria-label={listening ? 'Stop microphone' : 'Start microphone'}>
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
            <button type="submit" className="u7-assistant-send-button" disabled={!input.trim() || loading} aria-label="Send message">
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
            <button type="button" className="u7-assistant-manage-link" onClick={() => onNavigateTab('api')}>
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
                ['Open trading', 'open trading']
              ].map(([label, command]) => (
                <button key={command} type="button" onClick={() => void sendMessage(command)}>
                  {label}<ChevronRight size={14} />
                </button>
              ))}
            </div>
          </section>

          <p className="u7-assistant-privacy-note">
            Microphone access starts only after you press Talk. Browser speech-recognition services may process audio; spoken replies use your device’s available speech voices.
          </p>
        </aside>
      </div>
    </div>
  );
}
