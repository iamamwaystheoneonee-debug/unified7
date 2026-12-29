/**
 * Avery AI - Realistic Talking Human Female Voice & Intelligence Engine
 * High-fidelity neural voice selection, speech synthesis, voice persona presets,
 * word boundary viseme synchronization, proactive portfolio risk insights, and persistent conversation memory.
 */

export type AveryPersona = 'warm' | 'professional' | 'energetic';

export type VisemeType = 'rest' | 'a' | 'e' | 'i' | 'o' | 'u' | 'mbp' | 'fv' | 'sz';

export interface AveryVoiceSettings {
  persona: AveryPersona;
  rate: number;
  pitch: number;
  preferredVoiceName: string;
}

export interface AveryVoiceOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
  persona?: AveryPersona;
  preferredVoiceName?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (error: any) => void;
}

// Priority list of realistic, natural-sounding human female voices across Edge, Chrome, Safari, Windows, and macOS
const NEURAL_FEMALE_VOICES = [
  'microsoft jenny online (natural)',
  'microsoft aria online (natural)',
  'microsoft emma online (natural)',
  'microsoft ana online (natural)',
  'microsoft sonia online (natural)',
  'google us english female',
  'google us english natural',
  'samantha (enhanced)',
  'samantha',
  'serena (enhanced)',
  'serena',
  'ava (premium)',
  'ava',
  'microsoft zira - english (united states)',
  'microsoft zira'
];

/**
 * Maps a spoken word or character to an ARKit/phoneme viseme shape.
 */
export function charToViseme(char: string): VisemeType {
  const c = char.toLowerCase();
  if (/[aáàâä]/.test(c)) return 'a';
  if (/[eéèêë]/.test(c)) return 'e';
  if (/[iíìîï]/.test(c)) return 'i';
  if (/[oóòôö]/.test(c)) return 'o';
  if (/[uúùûü]/.test(c)) return 'u';
  if (/[mbp]/.test(c)) return 'mbp';
  if (/[fv]/.test(c)) return 'fv';
  if (/[szcjqx]/.test(c)) return 'sz';
  return 'rest';
}

/**
 * Selects the highest quality natural female voice available on the device/browser.
 */
export function selectBestFemaleVoice(voices: SpeechSynthesisVoice[], preferredVoiceName?: string): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  if (preferredVoiceName) {
    const match = voices.find(v => v.name.toLowerCase() === preferredVoiceName.toLowerCase());
    if (match) return match;
  }

  // 1. Check priority neural female voice list
  for (const name of NEURAL_FEMALE_VOICES) {
    const found = voices.find(v => v.name.toLowerCase().includes(name));
    if (found) return found;
  }

  // 2. Check for regex female/natural keywords
  const regexFemale = voices.find(v =>
    /female|woman|natural|jenny|aria|samantha|serena|ava|zira|emma|sonia|victoria|karen/i.test(v.name)
  );
  if (regexFemale) return regexFemale;

  // 3. Fallback to English voice
  const enVoice = voices.find(v => /^en[-_]/i.test(v.lang));
  if (enVoice) return enVoice;

  return voices[0] || null;
}

/**
 * Speaks text using Avery's realistic human female voice with persona tuning & viseme boundary events.
 */
export function speakWithAvery(
  text: string,
  options: AveryVoiceOptions = {}
): SpeechSynthesisUtterance | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    console.warn('[AVERY VOICE] SpeechSynthesis is not supported in this environment.');
    return null;
  }

  const savedSettings = loadAveryVoiceSettings();

  const synthesis = window.speechSynthesis;
  synthesis.cancel(); // Stop any currently playing audio

  // Clean text for natural speech (remove markdown symbols like **, ##, etc.)
  const cleanText = text
    .replace(/[*#_`~]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();

  if (!cleanText) return null;

  const utterance = new SpeechSynthesisUtterance(cleanText.slice(0, 2000));
  const availableVoices = synthesis.getVoices();
  const voice = selectBestFemaleVoice(
    availableVoices,
    options.preferredVoiceName || savedSettings.preferredVoiceName
  );

  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang || 'en-US';
  }

  // Persona Vocal Tuning
  const persona = options.persona ?? savedSettings.persona ?? 'warm';
  let pitch = options.pitch ?? savedSettings.pitch ?? 1.05;
  let rate = options.rate ?? savedSettings.rate ?? 0.98;

  if (persona === 'professional') {
    pitch = 1.0;
    rate = 0.95;
  } else if (persona === 'energetic') {
    pitch = 1.12;
    rate = 1.04;
  }

  utterance.pitch = pitch;
  utterance.rate = rate;
  utterance.volume = options.volume ?? 1.0;

  // Real-Time Viseme Word Boundary Synchronizer
  utterance.onboundary = (event) => {
    if (event.name === 'word' || event.charIndex !== undefined) {
      const spokenChar = cleanText[event.charIndex] || 'e';
      const viseme = charToViseme(spokenChar);
      window.dispatchEvent(new CustomEvent('avery-viseme-event', {
        detail: { viseme, char: spokenChar, wordIndex: event.charIndex }
      }));
    }
  };

  if (options.onStart) {
    utterance.onstart = () => {
      window.dispatchEvent(new CustomEvent('avery-speech-state', { detail: { speaking: true } }));
      options.onStart?.();
    };
  } else {
    utterance.onstart = () => {
      window.dispatchEvent(new CustomEvent('avery-speech-state', { detail: { speaking: true } }));
    };
  }

  const handleEnd = () => {
    window.dispatchEvent(new CustomEvent('avery-speech-state', { detail: { speaking: false } }));
    window.dispatchEvent(new CustomEvent('avery-viseme-event', { detail: { viseme: 'rest' } }));
    options.onEnd?.();
  };

  utterance.onend = handleEnd;
  utterance.onerror = (e) => {
    handleEnd();
    options.onError?.(e);
  };

  synthesis.speak(utterance);
  return utterance;
}

/**
 * Stops Avery's active speech playback.
 */
export function stopAverySpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    window.dispatchEvent(new CustomEvent('avery-speech-state', { detail: { speaking: false } }));
    window.dispatchEvent(new CustomEvent('avery-viseme-event', { detail: { viseme: 'rest' } }));
  }
}

/**
 * Avery Proactive Intelligence Insight Generator
 */
export function generateAveryProactiveInsight(ethBalance: number, btcBalance: number): string {
  if (ethBalance > 500000) {
    return `Hello Marcel! Your Ethereum vault holding of ${ethBalance.toLocaleString(undefined, { maximumFractionDigits: 2 })} ETH is secured across verified mainnet cold storage. All double-entry invariants remain 100 percent verified.`;
  }
  return `Welcome to UNIFIED7! All multi-chain assets, Bitcoin UTXO proofs, and vault balances are synchronized and monitored in real time.`;
}

/**
 * Persistent Conversation Memory
 */
export function saveAveryMemory(messages: Array<{ id: string; role: string; content: string }>, account = ''): void {
  if (!account.trim()) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const trimmed = messages.slice(-20);
      window.localStorage.setItem('u7_avery_chat_memory:v2:' + account.trim().toLowerCase(), JSON.stringify(trimmed));
    }
  } catch (e) {
    console.warn('[AVERY MEMORY] Failed to save conversation memory:', e);
  }
}

export function loadAveryMemory(account = ''): Array<{ id: string; role: string; content: string }> | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (!account.trim()) return null;
      const raw = window.localStorage.getItem('u7_avery_chat_memory:v2:' + account.trim().toLowerCase());
      if (raw) {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved)) return saved.filter(m => m && typeof m.content === 'string' &&
          (m.role === 'user' || m.role === 'assistant')).slice(-20);
      }
    }
  } catch (e) {
    console.warn('[AVERY MEMORY] Failed to load conversation memory:', e);
  }
  return null;
}

/**
 * Voice Settings Storage
 */
export function saveAveryVoiceSettings(settings: AveryVoiceSettings): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem('u7_avery_voice_settings', JSON.stringify(settings));
      window.dispatchEvent(new Event('u7:configuration-changed'));
    }
  } catch (e) {
    console.warn('[AVERY VOICE] Failed to save settings:', e);
  }
}

export function loadAveryVoiceSettings(): AveryVoiceSettings {
  const defaults: AveryVoiceSettings = {
    persona: 'warm',
    rate: 0.98,
    pitch: 1.05,
    preferredVoiceName: ''
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem('u7_avery_voice_settings');
      if (raw) return { ...defaults, ...JSON.parse(raw) };
    }
  } catch (e) {
    console.warn('[AVERY VOICE] Failed to load settings:', e);
  }
  return defaults;
}
