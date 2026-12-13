/**
 * Avery AI - Realistic Talking Human Female Voice Engine
 * High-fidelity neural voice selection, speech synthesis, and continuous interactive voice loop.
 */

export interface AveryVoiceOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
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
 * Speaks text using Avery's realistic human female voice.
 */
export function speakWithAvery(
  text: string,
  options: AveryVoiceOptions = {}
): SpeechSynthesisUtterance | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    console.warn('[AVERY VOICE] SpeechSynthesis is not supported in this environment.');
    return null;
  }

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
  const voice = selectBestFemaleVoice(availableVoices, options.preferredVoiceName);

  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang || 'en-US';
  }

  // Human-like vocal tuning: slightly warmer pitch and relaxed rate
  utterance.pitch = options.pitch ?? 1.05;
  utterance.rate = options.rate ?? 0.98;
  utterance.volume = options.volume ?? 1.0;

  if (options.onStart) utterance.onstart = options.onStart;
  if (options.onEnd) utterance.onend = options.onEnd;
  if (options.onError) utterance.onerror = options.onError;

  synthesis.speak(utterance);
  return utterance;
}

/**
 * Stops Avery's active speech playback.
 */
export function stopAverySpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
