import {
  charToVisemeCode,
  computePcmSliceTelemetry,
  extractAudioFormantTelemetry,
  publishAudioTelemetry,
  resetAudioTelemetry,
  type SpectralBands,
} from './avery-lipsync';

export interface VoiceOutputCallbacks {
  onStart: () => void;
  onAudioLevel: (level: number, activeWord: string, spectral?: SpectralBands) => void;
  onEnd: () => void;
  onSourceChange?: (source: 'gemini-tts' | 'browser-neural') => void;
  onAudioBlocked?: (blocked: boolean) => void;
}

function decodeWavBase64Pcm(base64: string): { samples: Float32Array; sampleRate: number } | null {
  try {
    const bin = atob(base64);
    if (bin.length < 48) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const view = new DataView(bytes.buffer);
    const sampleRate = view.getUint32(24, true) || 24000;
    // Locate 'data' subchunk safely
    let offset = 12;
    let dataSize = bytes.length - 44;
    let foundData = false;
    while (offset + 8 < bytes.length) {
      const id =
        String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      const chunkSize = view.getUint32(offset + 4, true);
      if (id === 'data') {
        offset += 8;
        dataSize = Math.min(chunkSize, bytes.length - offset);
        foundData = true;
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    if (!foundData) {
      offset = 44;
      dataSize = bytes.length - 44;
    }
    const sampleCount = Math.floor(dataSize / 2);
    const samples = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      samples[i] = view.getInt16(offset + i * 2, true) / 32768;
    }
    return { samples, sampleRate };
  } catch {
    return null;
  }
}

function buildWeightedWordTimings(text: string, durationMs: number): Array<{ word: string; startMs: number; endMs: number }> {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const weights = tokens.map((w) => {
    const letters = Math.max(2, w.replace(/[^a-zA-Z0-9]/g, '').length);
    const pauseWeight = /[.,!?;:]$/.test(w) ? 3.5 : 0.8;
    return letters + pauseWeight;
  });
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return tokens.map((w, idx) => {
    const startMs = (acc / totalW) * durationMs;
    acc += weights[idx];
    const endMs = (acc / totalW) * durationMs;
    return { word: w.replace(/[^a-zA-Z]/g, ''), startMs, endMs };
  });
}

const PREFERRED_FEMALE_VOICES = [
  'microsoft jenny online (natural)',
  'microsoft aria online (natural)',
  'microsoft emma online (natural)',
  'microsoft sonia online (natural)',
  'google us english female',
  'google us english',
  'samantha (enhanced)',
  'samantha',
  'ava (premium)',
  'ava',
  'serena',
  'karen',
  'victoria',
  'microsoft zira',
];

export function selectFemaleSpeechVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  for (const target of PREFERRED_FEMALE_VOICES) {
    const found = voices.find((v) => v.name.toLowerCase().includes(target));
    if (found) return found;
  }
  const en = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
  return en || voices[0];
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: unknown) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export class AveryVoiceDuplex {
  private audioCtx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private levelRaf = 0;
  private speaking = false;
  private micStream: MediaStream | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private vadTimer = 0;
  private recognition: SpeechRecognitionInstance | null = null;
  private listeningDesired = false;
  private activeHtmlAudio: HTMLAudioElement | null = null;
  private activeHtmlAudioUrl: string | null = null;
  private pendingReplayWav: {
    base64: string;
    text: string;
    callbacks: VoiceOutputCallbacks;
  } | null = null;

  isSpeaking(): boolean {
    return this.speaking;
  }

  unlockAudio(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtx();
      }
      const fireSilentUnlock = () => {
        if (!this.audioCtx || this.audioCtx.state !== 'running') return;
        try {
          const silent = this.audioCtx.createBuffer(1, 1, this.audioCtx.sampleRate || 48000);
          const src = this.audioCtx.createBufferSource();
          src.buffer = silent;
          src.connect(this.audioCtx.destination);
          src.start(0);
        } catch {
          // ignore
        }
        if (this.pendingReplayWav && !this.speaking) {
          const pending = this.pendingReplayWav;
          this.pendingReplayWav = null;
          this.speaking = true;
          pending.callbacks.onAudioBlocked?.(false);
          pending.callbacks.onStart();
          void this.playWavBase64(pending.base64, pending.text, pending.callbacks);
        }
      };

      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().then(fireSilentUnlock).catch(() => {});
      } else {
        fireSilentUnlock();
      }
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  }

  private clearHtmlAudio(): void {
    if (this.activeHtmlAudio) {
      try {
        this.activeHtmlAudio.pause();
        this.activeHtmlAudio.src = '';
      } catch {
        // ignore
      }
      this.activeHtmlAudio = null;
    }
    if (this.activeHtmlAudioUrl) {
      try {
        URL.revokeObjectURL(this.activeHtmlAudioUrl);
      } catch {
        // ignore
      }
      this.activeHtmlAudioUrl = null;
    }
  }

  stopSpeaking(): void {
    this.speaking = false;
    this.pendingReplayWav = null;
    cancelAnimationFrame(this.levelRaf);
    resetAudioTelemetry();
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // already stopped
      }
      this.activeSource = null;
    }
    this.clearHtmlAudio();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  async speak(text: string, callbacks: VoiceOutputCallbacks): Promise<void> {
    this.stopSpeaking();
    const cleaned = text.replace(/[*_`#]/g, '').trim();
    if (!cleaned) {
      callbacks.onEnd();
      return;
    }

    this.speaking = true;
    callbacks.onStart();

    // Try server-side Gemini 3.8 Flash Lite TTS first
    try {
      const res = await fetch('/api/avery/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleaned }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; audioBase64?: string };
        if (data.ok && data.audioBase64 && this.speaking) {
          callbacks.onSourceChange?.('gemini-tts');
          await this.playWavBase64(data.audioBase64, cleaned, callbacks);
          return;
        }
      }
    } catch {
      // Fall through to browser neural SpeechSynthesis
    }

    if (!this.speaking) {
      callbacks.onEnd();
      return;
    }

    callbacks.onSourceChange?.('browser-neural');
    await this.speakWithBrowserSynthesis(cleaned, callbacks);
  }

  private async playWavWithHtmlAudio(
    base64: string,
    text: string,
    callbacks: VoiceOutputCallbacks,
  ): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        const bin = atob(base64);
        const buf = new ArrayBuffer(bin.length);
        bytes = new Uint8Array(buf);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } catch {
        resolve(false);
        return;
      }

      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      this.clearHtmlAudio();
      const audio = new Audio(blobUrl);
      this.activeHtmlAudio = audio;
      this.activeHtmlAudioUrl = blobUrl;

      const decodedPcm = decodeWavBase64Pcm(base64);
      const wavDurationMs = decodedPcm
        ? Math.max(400, (decodedPcm.samples.length / decodedPcm.sampleRate) * 1000)
        : 4000;
      const timings = buildWeightedWordTimings(text, wavDurationMs);
      let lastUiNotify = 0;
      let finished = false;
      let watchdog = 0;

      const finishSuccess = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(watchdog);
        cancelAnimationFrame(this.levelRaf);
        this.clearHtmlAudio();
        this.speaking = false;
        resetAudioTelemetry();
        callbacks.onAudioLevel(0, '');
        callbacks.onEnd();
        resolve(true);
      };

      const pulse = () => {
        if (!this.speaking || this.activeHtmlAudio !== audio || finished) return;
        const curSec = Math.max(0, audio.currentTime || 0);
        const curMs = curSec * 1000;
        const activeToken =
          timings.find((t) => curMs >= t.startMs && curMs <= t.endMs)?.word || '';
        const telemetry = decodedPcm
          ? computePcmSliceTelemetry(
              decodedPcm.samples,
              decodedPcm.sampleRate,
              Math.floor(curSec * decodedPcm.sampleRate),
            )
          : { level: 0, spectral: { low: 0, mid: 0, high: 0 } };

        publishAudioTelemetry({
          speaking: true,
          level: telemetry.level,
          activeWord: activeToken,
          spectral: telemetry.spectral,
          delayMs: 0,
        });

        const now = performance.now();
        if (now - lastUiNotify >= 72) {
          lastUiNotify = now;
          callbacks.onAudioLevel(telemetry.level, activeToken, telemetry.spectral);
        }
        this.levelRaf = requestAnimationFrame(pulse);
      };

      audio.onended = finishSuccess;

      audio.onerror = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(watchdog);
        cancelAnimationFrame(this.levelRaf);
        this.clearHtmlAudio();
        resetAudioTelemetry();
        resolve(false);
      };

      audio
        .play()
        .then(() => {
          callbacks.onAudioBlocked?.(false);
          watchdog = window.setTimeout(finishSuccess, wavDurationMs + 2500);
          pulse();
        })
        .catch(() => {
          if (finished) return;
          finished = true;
          window.clearTimeout(watchdog);
          cancelAnimationFrame(this.levelRaf);
          this.clearHtmlAudio();
          resetAudioTelemetry();
          resolve(false);
        });
    });
  }

  private async playWavBase64(
    base64: string,
    text: string,
    callbacks: VoiceOutputCallbacks,
  ): Promise<void> {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume().catch(() => {});
      }

      if (this.audioCtx.state !== 'running') {
        const htmlPlayed = await this.playWavWithHtmlAudio(base64, text, callbacks);
        if (htmlPlayed) return;
        // Browser autoplay blocked both Web Audio and HTML5 Audio: store for instant replay upon user gesture
        this.pendingReplayWav = { base64, text, callbacks };
        this.speaking = false;
        resetAudioTelemetry();
        callbacks.onAudioBlocked?.(true);
        callbacks.onAudioLevel(0, '');
        callbacks.onEnd();
        return;
      }

      callbacks.onAudioBlocked?.(false);

      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }

      const audioBuffer = await this.audioCtx.decodeAudioData(bytes.buffer.slice(0));
      if (!this.speaking) {
        callbacks.onEnd();
        return;
      }

      const source = this.audioCtx.createBufferSource();
      source.buffer = audioBuffer;
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.14;
      source.connect(analyser);
      analyser.connect(this.audioCtx.destination);
      this.activeSource = source;

      const durationMs = Math.max(400, audioBuffer.duration * 1000);
      const timings = buildWeightedWordTimings(text, durationMs);
      const startCtxTime = this.audioCtx.currentTime;
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Uint8Array(analyser.fftSize);
      const sampleRate = this.audioCtx.sampleRate || 48000;
      const delayMs = Math.round(
        ((this.audioCtx.baseLatency || 0) + (this.audioCtx.outputLatency || 0.025)) * 1000,
      );
      let lastUiNotify = 0;

      const monitor = () => {
        if (!this.speaking || !this.audioCtx) return;
        const { level, spectral } = extractAudioFormantTelemetry(
          analyser,
          sampleRate,
          freqData,
          timeData,
        );
        const elapsedMs = Math.max(0, (this.audioCtx.currentTime - startCtxTime) * 1000);
        const activeWord =
          timings.find((t) => elapsedMs >= t.startMs && elapsedMs <= t.endMs)?.word || '';

        publishAudioTelemetry({
          speaking: true,
          level,
          activeWord,
          spectral,
          delayMs,
        });

        const now = performance.now();
        if (now - lastUiNotify >= 72) {
          lastUiNotify = now;
          callbacks.onAudioLevel(level, activeWord, spectral);
        }
        this.levelRaf = requestAnimationFrame(monitor);
      };

      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(watchdog);
          cancelAnimationFrame(this.levelRaf);
          this.activeSource = null;
          this.speaking = false;
          resetAudioTelemetry();
          callbacks.onAudioLevel(0, '');
          callbacks.onEnd();
          resolve();
        };
        const watchdog = window.setTimeout(done, durationMs + 2500);
        source.onended = done;
        source.start(0);
        monitor();
      });
    } catch {
      const htmlPlayed = await this.playWavWithHtmlAudio(base64, text, callbacks);
      if (!htmlPlayed) {
        await this.speakWithBrowserSynthesis(text, callbacks);
      }
    }
  }

  private speakWithBrowserSynthesis(
    text: string,
    callbacks: VoiceOutputCallbacks,
  ): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        this.speaking = false;
        callbacks.onEnd();
        resolve();
        return;
      }

      const synth = window.speechSynthesis;
      const utter = new SpeechSynthesisUtterance(text);
      const voice = selectFemaleSpeechVoice(synth.getVoices());
      if (voice) utter.voice = voice;
      utter.rate = 0.98;
      utter.pitch = 1.04;

      const utterStartMs = performance.now();
      const approxDurationMs = Math.max(800, text.split(/\s+/).filter(Boolean).length * 360);
      const fallbackTimings = buildWeightedWordTimings(text, approxDurationMs);
      let sawBoundaryEvent = false;
      let currentWord = '';
      let wordStartMs = utterStartMs;
      let wordDurationMs = 260;
      let wordTrailingPunctuation = false;
      let lastUiNotify = 0;

      utter.onboundary = (ev) => {
        if (ev.name === 'word') {
          sawBoundaryEvent = true;
          const rawSlice = text.slice(ev.charIndex, ev.charIndex + (ev.charLength || 10));
          const clean = rawSlice.split(/\s+/)[0] || rawSlice;
          wordTrailingPunctuation = /[.,!?;:]$/.test(clean);
          currentWord = clean.replace(/[^a-zA-Z]/g, '');
          wordStartMs = performance.now();
          wordDurationMs = Math.max(150, Math.min(480, currentWord.length * 52));
        }
      };

      const pulse = () => {
        if (!this.speaking) return;
        const now = performance.now();
        if (!sawBoundaryEvent && now - utterStartMs > 140) {
          const elapsed = now - utterStartMs;
          const match = fallbackTimings.find((t) => elapsed >= t.startMs && elapsed <= t.endMs);
          if (match) {
            currentWord = match.word;
            wordStartMs = utterStartMs + match.startMs;
            wordDurationMs = Math.max(120, match.endMs - match.startMs);
            wordTrailingPunctuation = false;
          } else {
            currentWord = '';
          }
        }
        const wordElapsed = now - wordStartMs;
        const progress = wordElapsed / Math.max(1, wordDurationMs);

        let level = 0;
        let spectral: SpectralBands = { low: 0, mid: 0, high: 0 };
        if (currentWord && progress <= 1.0) {
          const chIdx = Math.min(currentWord.length - 1, Math.floor(progress * currentWord.length));
          const vis = charToVisemeCode(currentWord[chIdx] || 'a');
          const shapeAmp =
            vis === 'aa' || vis === 'O'
              ? 0.72
              : vis === 'E' || vis === 'I'
                ? 0.48
                : vis === 'PP'
                  ? 0.04
                  : vis === 'FF' || vis === 'SS'
                    ? 0.30
                    : 0.38;
          // Natural intra-word envelope tapering cleanly at word boundary & punctuation pause
          const fade = Math.sin(Math.min(1, progress) * Math.PI);
          level = shapeAmp * (0.35 + 0.65 * fade);
          spectral = {
            low: vis === 'aa' || vis === 'O' ? level * 0.85 : level * 0.3,
            mid: vis === 'E' || vis === 'I' ? level * 0.85 : level * 0.3,
            high: vis === 'SS' || vis === 'FF' ? level * 0.85 : level * 0.15,
          };
        } else if (wordTrailingPunctuation && progress > 1.0) {
          level = 0;
        }

        publishAudioTelemetry({
          speaking: true,
          level,
          activeWord: currentWord,
          spectral,
          delayMs: 0,
        });

        if (now - lastUiNotify >= 72) {
          lastUiNotify = now;
          callbacks.onAudioLevel(level, currentWord, spectral);
        }
        this.levelRaf = requestAnimationFrame(pulse);
      };

      utter.onend = () => {
        cancelAnimationFrame(this.levelRaf);
        this.speaking = false;
        resetAudioTelemetry();
        callbacks.onAudioLevel(0, '');
        callbacks.onEnd();
        resolve();
      };

      utter.onerror = () => {
        cancelAnimationFrame(this.levelRaf);
        this.speaking = false;
        resetAudioTelemetry();
        callbacks.onAudioLevel(0, '');
        callbacks.onEnd();
        resolve();
      };

      synth.speak(utter);
      pulse();
    });
  }

  async startListening(handlers: {
    onTranscript: (finalText: string) => void;
    onInterim: (interimText: string) => void;
    onBargeIn: () => void;
    onMicLevel: (level: number) => void;
    onError: (msg: string) => void;
  }): Promise<void> {
    this.listeningDesired = true;

    // 1. Acoustic VAD stream with echo cancellation & noise suppression for barge-in
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!this.audioCtx) this.audioCtx = new AudioCtx();
        const src = this.audioCtx.createMediaStreamSource(this.micStream);
        this.micAnalyser = this.audioCtx.createAnalyser();
        this.micAnalyser.fftSize = 256;
        src.connect(this.micAnalyser);

        const timeBuf = new Uint8Array(this.micAnalyser.fftSize);
        let consecutiveVoiceFrames = 0;

        this.vadTimer = window.setInterval(() => {
          if (!this.micAnalyser || !this.listeningDesired) return;
          this.micAnalyser.getByteTimeDomainData(timeBuf);
          let sumSq = 0;
          for (let i = 0; i < timeBuf.length; i++) {
            const v = (timeBuf[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / timeBuf.length);
          handlers.onMicLevel(Math.min(1, rms * 5));

          // Barge-in interruption when user speaks clearly while Avery is talking
          if (this.speaking && rms > 0.085) {
            consecutiveVoiceFrames++;
            if (consecutiveVoiceFrames >= 3) {
              consecutiveVoiceFrames = 0;
              this.stopSpeaking();
              handlers.onBargeIn();
            }
          } else {
            consecutiveVoiceFrames = 0;
          }
        }, 65);
      } catch {
        handlers.onError('Microphone permission denied or unavailable.');
        this.listeningDesired = false;
        return;
      }
    }

    // 2. Speech recognition for continuous two-way transcription
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      handlers.onError(
        'Browser SpeechRecognition unavailable; microphone VAD active, please use text input or Chrome/Edge.',
      );
      return;
    }

    const rec = new SpeechRecCtor();
    if (!rec) return;
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';

    rec.onresult = (rawEvent: unknown) => {
      const event = rawEvent as {
        resultIndex: number;
        results: Array<{ isFinal: boolean; 0: { transcript: string } }>;
      };
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) finalChunk += res[0].transcript;
        else interim += res[0].transcript;
      }
      if (interim.trim()) handlers.onInterim(interim.trim());
      if (finalChunk.trim()) {
        if (this.speaking) {
          this.stopSpeaking();
          handlers.onBargeIn();
        }
        handlers.onTranscript(finalChunk.trim());
      }
    };

    rec.onerror = (err: unknown) => {
      const e = err as { error?: string };
      if (e.error && e.error !== 'no-speech' && e.error !== 'aborted') {
        handlers.onError(`Voice input error: ${e.error}`);
      }
    };

    rec.onend = () => {
      if (this.listeningDesired) {
        try {
          rec.start();
        } catch {
          // ignore restart race
        }
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      // ignore if already started
    }
  }

  stopListening(): void {
    this.listeningDesired = false;
    clearInterval(this.vadTimer);
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.micAnalyser = null;
  }

  dispose(): void {
    this.stopSpeaking();
    this.stopListening();
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
import { studioFetch as fetch } from './public-studio';
