export type AvatarExpression = 'idle' | 'listening' | 'thinking' | 'speaking';

export type VisemeCode = 'aa' | 'E' | 'I' | 'O' | 'U' | 'PP' | 'FF' | 'SS' | 'rest';

export interface SpectralBands {
  /** ~180–950 Hz (F1 vowel openness: aa, O) */
  low: number;
  /** ~950–2500 Hz (F2 spread/tongue frontness: E, I) */
  mid: number;
  /** ~2500–5500 Hz (F3/fricatives/plosives: SS, FF, t/k) */
  high: number;
  /** Optional ~200–460 Hz lower F1 band for U/O rounding */
  closeLow?: number;
  /** Optional ~520–1020 Hz upper F1 band for open aa */
  openLow?: number;
}

export interface VisemeFrame {
  code: VisemeCode;
  jawOpen: number;
  mouthWidth: number;
  mouthRound: number;
  lipPress: number;
  smile: number;
  browLift: number;
  /** Smooth speech energy 0..1 for prosody head/body sync */
  speechEnergy: number;
  /** Instant positive syllable emphasis burst 0..1 */
  stress: number;
}

export interface TelemetrySample {
  playAtMs: number;
  speaking: boolean;
  level: number;
  activeWord: string;
  spectral: SpectralBands;
}

const ZERO_BANDS: SpectralBands = { low: 0, mid: 0, high: 0, closeLow: 0, openLow: 0 };
const telemetryQueue: TelemetrySample[] = [];
let rollingSpeechBaseline = 0.18;
let latestImmediateTelemetry: TelemetrySample = {
  playAtMs: 0,
  speaking: false,
  level: 0,
  activeWord: '',
  spectral: { ...ZERO_BANDS },
};

export function publishAudioTelemetry(sample: {
  speaking: boolean;
  level: number;
  activeWord: string;
  spectral?: SpectralBands;
  delayMs?: number;
}): void {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const delay = Math.max(0, Math.min(110, sample.delayMs ?? 0));
  const entry: TelemetrySample = {
    playAtMs: now + delay,
    speaking: sample.speaking,
    level: sample.level,
    activeWord: sample.activeWord,
    spectral: sample.spectral ? { ...sample.spectral } : { ...ZERO_BANDS },
  };
  latestImmediateTelemetry = entry;
  telemetryQueue.push(entry);
  if (telemetryQueue.length > 36) {
    telemetryQueue.splice(0, telemetryQueue.length - 36);
  }
}

export function resetAudioTelemetry(): void {
  telemetryQueue.length = 0;
  rollingSpeechBaseline = 0.18;
  latestImmediateTelemetry = {
    playAtMs: 0,
    speaking: false,
    level: 0,
    activeWord: '',
    spectral: { ...ZERO_BANDS },
  };
}

export function readSyncedAudioTelemetry(): TelemetrySample {
  if (!latestImmediateTelemetry.speaking && telemetryQueue.length === 0) {
    return latestImmediateTelemetry;
  }
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  while (telemetryQueue.length > 1 && telemetryQueue[1].playAtMs <= now) {
    telemetryQueue.shift();
  }
  const head = telemetryQueue[0];
  if (!head) return latestImmediateTelemetry;
  return head;
}

const VISEME_SHAPES: Record<
  VisemeCode,
  { jaw: number; width: number; round: number; press: number }
> = {
  aa: { jaw: 0.86, width: 0.50, round: 0.08, press: 0.0 },
  E: { jaw: 0.44, width: 0.90, round: 0.04, press: 0.0 },
  I: { jaw: 0.24, width: 0.95, round: 0.02, press: 0.0 },
  O: { jaw: 0.66, width: 0.14, round: 0.90, press: 0.0 },
  U: { jaw: 0.34, width: 0.10, round: 0.96, press: 0.0 },
  PP: { jaw: 0.0, width: 0.28, round: 0.0, press: 0.94 },
  FF: { jaw: 0.10, width: 0.56, round: 0.05, press: 0.44 },
  SS: { jaw: 0.16, width: 0.78, round: 0.04, press: 0.10 },
  rest: { jaw: 0.0, width: 0.42, round: 0.04, press: 0.0 },
};

export function charToVisemeCode(ch: string): VisemeCode {
  const c = ch.toLowerCase();
  if (/[aáà]/.test(c)) return 'aa';
  if (/[eéè]/.test(c)) return 'E';
  if (/[iíy]/.test(c)) return 'I';
  if (/[oóò]/.test(c)) return 'O';
  if (/[uúw]/.test(c)) return 'U';
  if (/[mbp]/.test(c)) return 'PP';
  if (/[fv]/.test(c)) return 'FF';
  if (/[szcjqxtdnlrkg]/.test(c)) return 'SS';
  return 'rest';
}

export function classifySpectralViseme(
  amp: number,
  spectral: SpectralBands,
  activeWord: string,
  elapsedSec: number,
): VisemeCode {
  if (amp < 0.024) return 'rest';

  const { low, mid, high, closeLow, openLow } = spectral;
  const sum = Math.max(0.001, low + mid + high);
  const lowShare = low / sum;
  const midShare = mid / sum;
  const highShare = high / sum;

  // Fricatives / sibilants have high-band F3 dominance with weaker F1
  if (highShare > 0.33 && lowShare < 0.35) {
    return activeWord && /[fv]/i.test(activeWord) ? 'FF' : 'SS';
  }
  // Bilabial consonant transient dips close lips cleanly
  if (amp < 0.14 && activeWord && /^[mbp]/i.test(activeWord)) {
    return 'PP';
  }
  // Open vs rounded back vowels split using upper F1 (openLow) vs lower F1 (closeLow) when available
  if (lowShare > 0.46) {
    if (typeof openLow === 'number' && typeof closeLow === 'number' && openLow + closeLow > 0.01) {
      if (closeLow > openLow * 1.38 && midShare < 0.25) {
        return closeLow > openLow * 2.2 || amp < 0.46 ? 'U' : 'O';
      }
      return openLow >= closeLow * 0.85 ? 'aa' : 'O';
    }
    return midShare < 0.24 ? 'O' : 'aa';
  }
  // Front spread vowels (E, I) have strong F2
  if (midShare > 0.39) {
    return lowShare > 0.31 ? 'E' : 'I';
  }
  if (activeWord) {
    const clean = activeWord.replace(/[^a-zA-Z]/g, '');
    if (clean.length) {
      const idx = Math.floor((elapsedSec * 11) % clean.length);
      return charToVisemeCode(clean[idx]);
    }
  }
  return low >= mid ? 'aa' : 'U';
}

export function computeVisemeFrame(
  mode: AvatarExpression,
  audioAmplitude: number,
  activeWord: string,
  elapsedSec: number,
  spectral?: SpectralBands,
): VisemeFrame {
  const amp = Math.min(1, Math.max(0, audioAmplitude));
  if (mode !== 'speaking') {
    return {
      code: 'rest',
      jawOpen: 0.0,
      mouthWidth: mode === 'listening' ? 0.46 : 0.43,
      mouthRound: 0.04,
      lipPress: 0.0,
      smile: mode === 'idle' ? 0.28 : mode === 'listening' ? 0.38 : 0.14,
      browLift: mode === 'listening' ? 0.34 : mode === 'thinking' ? 0.44 : 0.08,
      speechEnergy: 0,
      stress: 0,
    };
  }

  // Crisp noise-gated audio envelope: closes lips tightly between syllables/words
  const gatedAmp = amp < 0.024 ? 0 : Math.min(1, Math.pow((amp - 0.024) / 0.80, 0.78));

  rollingSpeechBaseline = rollingSpeechBaseline * 0.94 + gatedAmp * 0.06;
  const stress =
    gatedAmp > 0.18
      ? Math.min(1, Math.max(0, (gatedAmp - rollingSpeechBaseline) * 2.8))
      : 0;

  let code: VisemeCode = 'rest';
  if (gatedAmp > 0) {
    if (spectral && spectral.low + spectral.mid + spectral.high > 0.008) {
      code = classifySpectralViseme(gatedAmp, spectral, activeWord, elapsedSec);
    } else if (activeWord) {
      const clean = activeWord.replace(/[^a-zA-Z]/g, '');
      const idx = clean.length ? Math.floor((elapsedSec * 11) % clean.length) : 0;
      code = clean.length ? charToVisemeCode(clean[idx]) : 'aa';
    } else {
      code = gatedAmp > 0.44 ? 'aa' : gatedAmp > 0.20 ? 'E' : 'SS';
    }
  }

  const shape = VISEME_SHAPES[code] || VISEME_SHAPES.rest;
  const jawOpen =
    gatedAmp === 0 ? 0 : Math.min(1, shape.jaw * (0.28 + gatedAmp * 0.88));

  return {
    code,
    jawOpen,
    mouthWidth:
      gatedAmp === 0
        ? 0.43
        : 0.28 + shape.width * (0.45 + 0.55 * gatedAmp),
    mouthRound: gatedAmp === 0 ? 0.04 : shape.round * (0.42 + 0.58 * gatedAmp),
    lipPress: gatedAmp === 0 ? 0.0 : shape.press * Math.min(1, 0.5 + gatedAmp * 0.5),
    smile: 0.22 + (1 - jawOpen) * 0.16 + stress * 0.14,
    browLift: 0.12 + gatedAmp * 0.26 + stress * 0.28,
    speechEnergy: gatedAmp,
    stress,
  };
}

export function extractAudioFormantTelemetry(
  analyser: AnalyserNode,
  sampleRate: number,
  freqData: Uint8Array<ArrayBuffer>,
  timeData: Uint8Array<ArrayBuffer>,
): { level: number; spectral: SpectralBands } {
  analyser.getByteFrequencyData(freqData);
  analyser.getByteTimeDomainData(timeData);

  let sumSq = 0;
  for (let i = 0; i < timeData.length; i++) {
    const centered = (timeData[i] - 128) / 128;
    sumSq += centered * centered;
  }
  const timeRms = Math.sqrt(sumSq / Math.max(1, timeData.length));

  const hzPerBin = Math.max(1, sampleRate / Math.max(2, analyser.fftSize));
  const avgRange = (minHz: number, maxHz: number) => {
    const start = Math.max(1, Math.floor(minHz / hzPerBin));
    const end = Math.min(freqData.length - 1, Math.ceil(maxHz / hzPerBin));
    if (end < start) return 0;
    let total = 0;
    for (let i = start; i <= end; i++) total += freqData[i];
    return total / ((end - start + 1) * 255);
  };

  const closeLow = avgRange(200, 460);
  const openLow = avgRange(520, 1020);
  const low = Math.max(closeLow, openLow, avgRange(200, 950));
  const mid = avgRange(1100, 2600);
  const high = avgRange(2800, 6200);
  const specEnergy = low * 0.50 + mid * 0.35 + high * 0.15;
  const level = Math.min(1, Math.max(timeRms * 4.6, specEnergy * 1.35));

  return {
    level: level < 0.022 ? 0 : level,
    spectral: { low, mid, high, closeLow, openLow },
  };
}

export function computePcmSliceTelemetry(
  samples: Float32Array,
  sampleRate: number,
  centerIndex: number,
): { level: number; spectral: SpectralBands } {
  const winLen = Math.min(512, Math.max(128, Math.round(sampleRate * 0.022)));
  const start = Math.max(0, centerIndex - Math.floor(winLen / 2));
  const end = Math.min(samples.length, start + winLen);
  const n = end - start;
  if (n <= 8) return { level: 0, spectral: { ...ZERO_BANDS } };

  let sumSq = 0;
  let diffSumSq = 0;
  let zeroCross = 0;
  let prev = samples[start];
  for (let i = start; i < end; i++) {
    const x = samples[i];
    sumSq += x * x;
    const d = x - prev;
    diffSumSq += d * d;
    if ((x >= 0 && prev < 0) || (x < 0 && prev >= 0)) zeroCross++;
    prev = x;
  }

  const rms = Math.sqrt(sumSq / n);
  const level = Math.min(1, rms * 4.6);
  if (level < 0.022) {
    return { level: 0, spectral: { ...ZERO_BANDS } };
  }

  const zcrHz = (zeroCross * 0.5 * sampleRate) / n;
  const highRatio = Math.min(1, Math.sqrt(diffSumSq / Math.max(1e-7, sumSq)) * 0.65);
  const high = Math.min(1, Math.max(0, (zcrHz - 1400) / 3000) * 0.65 + highRatio * 0.35) * level;
  const mid = Math.min(1, Math.max(0, 1 - Math.abs(zcrHz - 1350) / 1400)) * level * 0.85;
  const low = Math.max(0.05, 1 - highRatio * 0.8) * level;
  const closeLow = zcrHz < 520 ? low * 0.9 : low * 0.45;
  const openLow = zcrHz >= 520 ? low * 0.95 : low * 0.55;

  return { level, spectral: { low, mid, high, closeLow, openLow } };
}

