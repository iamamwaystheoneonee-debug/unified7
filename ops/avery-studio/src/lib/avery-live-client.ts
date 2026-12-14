import {
  extractAudioFormantTelemetry,
  publishAudioTelemetry,
  resetAudioTelemetry,
  type SpectralBands,
} from './avery-lipsync';

import type { AppControlCommand, LearnedSkillRecord } from './avery-app-operator';

export interface LiveSessionHandlers {
  onReady: () => void;
  onSpeakingChange: (speaking: boolean) => void;
  onAudioLevel: (level: number, activeWord: string, spectral?: SpectralBands) => void;
  onMicLevel: (level: number) => void;
  onInputTranscript: (delta: string) => void;
  onOutputTranscript: (delta: string) => void;
  onTurnComplete: () => void;
  onInterrupted: () => void;
  onAudioBlocked?: (blocked: boolean) => void;
  onMemoryUpdated?: (snapshot: {
    facts?: unknown[];
    learnedSkills?: LearnedSkillRecord[];
    rollingSummary?: string;
    revision?: number;
  }) => void;
  onKnowledgeUpdated?: (knowledge: unknown) => void;
  onIntentStaged?: (ticket: unknown) => void;
  onIntentUpdated?: (payload: {
    ticket: unknown;
    trustPolicy?: unknown;
    rolling24hUsedUsd?: number;
  }) => void;
  onTelemetryUpdated?: (payload: {
    snapshot?: unknown;
    trustPolicy?: unknown;
    rolling24hUsedUsd?: number;
  }) => void;
  onAppCommands?: (commands: AppControlCommand[]) => void;
  onError: (reason: string) => void;
  onClose: () => void;
}

function downsampleFloat32(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || fromRate <= 0) return input;
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[idx] ?? 0;
    const b = input[Math.min(input.length - 1, idx + 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

function floatTo16BitPcmBase64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(len / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

function encodePcm24kToWavBlob(base64Chunks: string[]): Blob | null {
  if (!base64Chunks.length) return null;
  const byteChunks: Uint8Array[] = [];
  let totalBytes = 0;
  for (const b64 of base64Chunks) {
    try {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      byteChunks.push(arr);
      totalBytes += arr.length;
    } catch {
      // skip malformed chunk
    }
  }
  if (totalBytes === 0) return null;

  const wav = new ArrayBuffer(44 + totalBytes);
  const view = new DataView(wav);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 24000, true); // 24kHz
  view.setUint32(28, 24000 * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalBytes, true);

  const outBytes = new Uint8Array(wav, 44);
  let cursor = 0;
  for (const chunk of byteChunks) {
    outBytes.set(chunk, cursor);
    cursor += chunk.length;
  }
  return new Blob([wav], { type: 'audio/wav' });
}

function createAudioCtx(preferredRate?: number): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (preferredRate) {
    try {
      return new AudioCtx({ sampleRate: preferredRate });
    } catch {
      return new AudioCtx();
    }
  }
  return new AudioCtx();
}

export class AveryLiveSessionClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private outputGain: GainNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private micStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private inputMuteGain: GainNode | null = null;
  private scheduledNodes = new Set<AudioBufferSourceNode>();
  private pendingSuspendedPcm: string[] = [];
  private activeFallbackAudio: HTMLAudioElement | null = null;
  private activeFallbackUrl: string | null = null;
  private activeHandlers: LiveSessionHandlers | null = null;
  private muted = false;
  private nextStartTime = 0;
  private transcriptCursorSec = 0;
  private levelRaf = 0;
  private active = false;
  private lastWord = '';
  private wordTimeline: Array<{ word: string; atSec: number }> = [];
  private lastUiNotifyMs = 0;

  private ensureOutputGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.outputCtx || this.outputCtx.state === 'closed') {
      // Use native hardware sample rate so playback works cleanly alongside any mic device;
      // 24kHz PCM AudioBuffers are natively resampled by Web Audio without pitch shift.
      this.outputCtx = createAudioCtx();
      this.outputGain = null;
      this.outputAnalyser = null;
    }
    if (!this.outputGain || !this.outputAnalyser) {
      this.outputGain = this.outputCtx.createGain();
      this.outputGain.gain.value = this.muted ? 0 : 1;
      this.outputAnalyser = this.outputCtx.createAnalyser();
      this.outputAnalyser.fftSize = 1024;
      this.outputAnalyser.smoothingTimeConstant = 0.14;
      this.outputGain.connect(this.outputAnalyser);
      this.outputAnalyser.connect(this.outputCtx.destination);
    }
    return this.outputCtx;
  }

  prewarmOutput(): void {
    const ctx = this.ensureOutputGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (ctx.state === 'running') {
          this.activeHandlers?.onAudioBlocked?.(false);
          if (this.pendingSuspendedPcm.length && this.activeHandlers) {
            this.flushPendingPcm(this.activeHandlers);
          }
        }
      }).catch(() => {});
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.outputGain && this.outputCtx) {
      this.outputGain.gain.setValueAtTime(muted ? 0 : 1, this.outputCtx.currentTime);
    }
    if (this.activeFallbackAudio) {
      this.activeFallbackAudio.muted = muted;
    }
  }

  isOutputSuspended(): boolean {
    return Boolean(this.outputCtx && this.outputCtx.state === 'suspended');
  }

  isConnected(): boolean {
    return this.active && this.ws?.readyState === WebSocket.OPEN;
  }

  async connect(sessionId: string, handlers: LiveSessionHandlers): Promise<boolean> {
    const prewarmedOutput = this.outputCtx && this.outputCtx.state !== 'closed' ? this.outputCtx : null;
    const prewarmedGain = this.outputGain;
    const prewarmedAnalyser = this.outputAnalyser;
    this.outputCtx = null;
    this.outputGain = null;
    this.outputAnalyser = null;
    this.disconnect();
    this.active = true;
    this.activeHandlers = handlers;

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch {
      prewarmedOutput?.close().catch(() => {});
      this.active = false;
      this.activeHandlers = null;
      handlers.onError('Microphone permission denied.');
      return false;
    }

    this.inputCtx = createAudioCtx(16000);
    if (prewarmedOutput) {
      this.outputCtx = prewarmedOutput;
      this.outputGain = prewarmedGain;
      this.outputAnalyser = prewarmedAnalyser;
    }
    const outCtx = this.ensureOutputGraph();

    await Promise.all([
      this.inputCtx.resume().catch(() => {}),
      outCtx ? outCtx.resume().catch(() => {}) : Promise.resolve(),
    ]);

    if (outCtx) {
      outCtx.onstatechange = () => {
        if (!this.active || !this.outputCtx) return;
        const running = this.outputCtx.state === 'running';
        handlers.onAudioBlocked?.(!running);
        if (running && this.pendingSuspendedPcm.length) {
          this.flushPendingPcm(handlers);
        }
      };
      if (outCtx.state === 'suspended') {
        handlers.onAudioBlocked?.(true);
      } else {
        handlers.onAudioBlocked?.(false);
      }
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/avery-live?sessionId=${encodeURIComponent(sessionId)}`;

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      if (wsUrl) { resolve(false); return; } // Public studio uses local replies only.
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      const freqData = new Uint8Array(this.outputAnalyser!.frequencyBinCount);
      const timeData = new Uint8Array(this.outputAnalyser!.fftSize);
      const outSampleRate = this.outputCtx?.sampleRate || 48000;
      const monitorOutput = () => {
        if (!this.active || !this.outputAnalyser || !this.outputCtx) return;
        const htmlPlaying = Boolean(
          this.activeFallbackAudio && !this.activeFallbackAudio.paused && !this.activeFallbackAudio.ended,
        );
        const playing =
          (this.scheduledNodes.size > 0 && this.outputCtx.state === 'running') || htmlPlaying;
        const nowPerf = performance.now();
        if (playing) {
          const ctxTime = this.outputCtx.currentTime;
          while (this.wordTimeline.length > 1 && this.wordTimeline[1].atSec <= ctxTime + 0.05) {
            this.wordTimeline.shift();
          }
          const activeWord = this.wordTimeline[0]?.word || this.lastWord;
          const delayMs = Math.round(
            ((this.outputCtx.baseLatency || 0) + (this.outputCtx.outputLatency || 0.025)) * 1000,
          );
          const { level, spectral } = htmlPlaying
            ? { level: 0.42, spectral: { low: 0.38, mid: 0.35, high: 0.16 } }
            : extractAudioFormantTelemetry(
                this.outputAnalyser,
                outSampleRate,
                freqData,
                timeData,
              );
          publishAudioTelemetry({
            speaking: true,
            level,
            activeWord,
            spectral,
            delayMs,
          });
          if (nowPerf - this.lastUiNotifyMs >= 72) {
            this.lastUiNotifyMs = nowPerf;
            handlers.onAudioLevel(level, activeWord, spectral);
          }
        } else {
          resetAudioTelemetry();
          if (nowPerf - this.lastUiNotifyMs >= 72) {
            this.lastUiNotifyMs = nowPerf;
            handlers.onAudioLevel(0, '');
          }
        }
        this.levelRaf = requestAnimationFrame(monitorOutput);
      };

      const startMicPump = () => {
        if (!this.inputCtx || !this.micStream) return;
        const src = this.inputCtx.createMediaStreamSource(this.micStream);
        // 1024 samples cuts mic capture latency ~4x (64ms @ 16kHz / 21ms @ 48kHz)
        const proc = this.inputCtx.createScriptProcessor(1024, 1, 1);
        const muteGain = this.inputCtx.createGain();
        muteGain.gain.value = 0;
        const actualRate = this.inputCtx.sampleRate || 16000;
        this.processor = proc;
        this.inputMuteGain = muteGain;
        proc.onaudioprocess = (ev) => {
          if (!this.active || ws.readyState !== WebSocket.OPEN) return;
          const rawSamples = ev.inputBuffer.getChannelData(0);
          let sumSq = 0;
          for (let i = 0; i < rawSamples.length; i++) sumSq += rawSamples[i] * rawSamples[i];
          handlers.onMicLevel(Math.min(1, Math.sqrt(sumSq / rawSamples.length) * 6));
          const pcm16k =
            actualRate !== 16000 ? downsampleFloat32(rawSamples, actualRate, 16000) : rawSamples;
          ws.send(JSON.stringify({ type: 'audio', audio: floatTo16BitPcmBase64(pcm16k) }));
        };
        src.connect(proc);
        proc.connect(muteGain);
        muteGain.connect(this.inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            text?: string;
            error?: string;
            snapshot?: {
              facts?: unknown[];
              learnedSkills?: LearnedSkillRecord[];
              rollingSummary?: string;
              revision?: number;
            };
            knowledge?: unknown;
            ticket?: unknown;
            trustPolicy?: unknown;
            rolling24hUsedUsd?: number;
            commands?: AppControlCommand[];
          };

          if (msg.type === 'ready') {
            if (!settled) {
              settled = true;
              startMicPump();
              monitorOutput();
              handlers.onReady();
              resolve(true);
            }
          } else if (msg.type === 'audio' && msg.data) {
            this.queuePcmChunk(msg.data, handlers);
          } else if (msg.type === 'interrupted') {
            this.clearOutputQueue(handlers);
            handlers.onInterrupted();
          } else if (msg.type === 'inputTranscript' && msg.text) {
            handlers.onInputTranscript(msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            const words = msg.text.trim().split(/\s+/).filter(Boolean);
            if (words.length) {
              const ctxNow = this.outputCtx?.currentTime || 0;
              const audioHorizon = Math.max(ctxNow, this.nextStartTime);
              if (this.transcriptCursorSec < ctxNow - 0.04) {
                this.transcriptCursorSec = ctxNow;
              }
              let cursor = Math.min(this.transcriptCursorSec, audioHorizon);
              words.forEach((raw) => {
                const clean = raw.replace(/[^a-zA-Z]/g, '');
                if (!clean) return;
                this.lastWord = clean;
                this.wordTimeline.push({ word: clean, atSec: cursor });
                const dur = Math.max(0.11, Math.min(0.42, clean.length * 0.052 + 0.06));
                cursor = Math.min(audioHorizon + 0.12, cursor + dur);
              });
              this.transcriptCursorSec = cursor;
              if (this.wordTimeline.length > 64) {
                this.wordTimeline.splice(0, this.wordTimeline.length - 64);
              }
            }
            handlers.onOutputTranscript(msg.text);
          } else if (msg.type === 'memoryUpdated' && msg.snapshot) {
            handlers.onMemoryUpdated?.(msg.snapshot);
          } else if (msg.type === 'knowledgeUpdated' && msg.knowledge) {
            handlers.onKnowledgeUpdated?.(msg.knowledge);
          } else if (msg.type === 'intentStaged' && msg.ticket) {
            handlers.onIntentStaged?.(msg.ticket);
          } else if (msg.type === 'intentUpdated' && msg.ticket) {
            handlers.onIntentUpdated?.({
              ticket: msg.ticket,
              trustPolicy: msg.trustPolicy,
              rolling24hUsedUsd: msg.rolling24hUsedUsd,
            });
          } else if (msg.type === 'telemetryUpdated' && msg.snapshot) {
            handlers.onTelemetryUpdated?.({
              snapshot: msg.snapshot,
              trustPolicy: msg.trustPolicy,
              rolling24hUsedUsd: msg.rolling24hUsedUsd,
            });
          } else if (msg.type === 'appCommands' && Array.isArray(msg.commands)) {
            handlers.onAppCommands?.(msg.commands);
          } else if (msg.type === 'turnComplete') {
            this.transcriptCursorSec = 0;
            // If Web Audio remained suspended throughout the turn, attempt HTML <audio> WAV fallback
            if (this.pendingSuspendedPcm.length > 0 && this.outputCtx?.state !== 'running') {
              void this.playPendingViaHtmlAudioFallback(handlers);
            }
            handlers.onTurnComplete();
          } else if (msg.type === 'error') {
            const reason = msg.error || 'Live API unavailable';
            if (!settled) {
              settled = true;
              this.disconnect();
              handlers.onError(reason);
              resolve(false);
            } else {
              handlers.onError(reason);
            }
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          this.disconnect();
          handlers.onError('WebSocket live bridge unreachable');
          resolve(false);
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
        if (this.active) {
          this.disconnect();
          handlers.onClose();
        }
      };
    });
  }

  sendVideoFrame(jpegDataUrl: string): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'video', video: jpegDataUrl }));
    }
  }

  sendTextTurn(text: string): void {
    if (this.ws?.readyState === WebSocket.OPEN && text.trim()) {
      this.resumeAudio();
      this.ws.send(JSON.stringify({ type: 'text', text: text.trim() }));
    }
  }

  sendGreet(): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.resumeAudio();
      this.ws.send(JSON.stringify({ type: 'greet' }));
    }
  }

  resumeAudio(): void {
    if (this.inputCtx?.state === 'suspended') {
      this.inputCtx.resume().catch(() => {});
    }
    const ctx = this.ensureOutputGraph();
    if (!ctx) return;

    const unlockAndFlush = () => {
      if (!this.outputCtx || this.outputCtx.state !== 'running') return;
      try {
        // Trigger a 1-sample zero buffer so Safari/Chrome finalize hardware output unlock
        const silent = this.outputCtx.createBuffer(1, 1, this.outputCtx.sampleRate || 48000);
        const src = this.outputCtx.createBufferSource();
        src.buffer = silent;
        src.connect(this.outputCtx.destination);
        src.start(0);
      } catch {
        // ignore
      }
      this.activeHandlers?.onAudioBlocked?.(false);
      if (this.pendingSuspendedPcm.length && this.activeHandlers) {
        this.flushPendingPcm(this.activeHandlers);
      }
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(unlockAndFlush).catch(() => {});
    } else if (ctx.state === 'running') {
      unlockAndFlush();
    }
  }

  private flushPendingPcm(handlers: LiveSessionHandlers): void {
    if (!this.outputCtx || this.outputCtx.state !== 'running') return;
    if (this.pendingSuspendedPcm.length === 0) return;
    const queued = this.pendingSuspendedPcm.splice(0, this.pendingSuspendedPcm.length);
    for (const chunk of queued) {
      this.schedulePcmBuffer(chunk, handlers);
    }
  }

  private async playPendingViaHtmlAudioFallback(handlers: LiveSessionHandlers): Promise<void> {
    if (this.muted || this.pendingSuspendedPcm.length === 0) return;
    const chunks = this.pendingSuspendedPcm.slice();
    const blob = encodePcm24kToWavBlob(chunks);
    if (!blob) return;

    const url = URL.createObjectURL(blob);
    this.stopFallbackAudio();
    const audio = new Audio(url);
    audio.muted = this.muted;
    this.activeFallbackAudio = audio;
    this.activeFallbackUrl = url;

    audio.onended = () => {
      this.stopFallbackAudio();
      resetAudioTelemetry();
      handlers.onSpeakingChange(false);
      handlers.onAudioLevel(0, '');
    };
    audio.onerror = () => {
      this.stopFallbackAudio();
    };

    try {
      await audio.play();
      this.pendingSuspendedPcm = [];
      handlers.onAudioBlocked?.(false);
      handlers.onSpeakingChange(true);
    } catch {
      // Autoplay blocked: keep chunks buffered in pendingSuspendedPcm until user taps Enable Sound
      this.stopFallbackAudio();
      handlers.onAudioBlocked?.(true);
    }
  }

  private stopFallbackAudio(): void {
    if (this.activeFallbackAudio) {
      try {
        this.activeFallbackAudio.pause();
        this.activeFallbackAudio.src = '';
      } catch {
        // ignore
      }
      this.activeFallbackAudio = null;
    }
    if (this.activeFallbackUrl) {
      try {
        URL.revokeObjectURL(this.activeFallbackUrl);
      } catch {
        // ignore
      }
      this.activeFallbackUrl = null;
    }
  }

  private queuePcmChunk(base64: string, handlers: LiveSessionHandlers): void {
    const ctx = this.ensureOutputGraph();
    if (!ctx || !this.outputGain || !this.outputAnalyser) return;

    if (ctx.state === 'suspended') {
      this.pendingSuspendedPcm.push(base64);
      if (this.pendingSuspendedPcm.length > 240) {
        this.pendingSuspendedPcm.shift();
      }
      handlers.onAudioBlocked?.(true);
      ctx
        .resume()
        .then(() => {
          if (this.outputCtx?.state === 'running') {
            handlers.onAudioBlocked?.(false);
            this.flushPendingPcm(handlers);
          }
        })
        .catch(() => {});
      return;
    }

    this.schedulePcmBuffer(base64, handlers);
  }

  private schedulePcmBuffer(base64: string, handlers: LiveSessionHandlers): void {
    if (!this.outputCtx || !this.outputGain || !this.outputAnalyser) return;
    const samples = base64PcmToFloat32(base64);
    if (!samples.length) return;

    const buf = this.outputCtx.createBuffer(1, samples.length, 24000);
    buf.getChannelData(0).set(samples);

    const node = this.outputCtx.createBufferSource();
    node.buffer = buf;
    node.connect(this.outputGain);

    const now = this.outputCtx.currentTime;
    if (this.nextStartTime < now) {
      this.nextStartTime = now + 0.015;
    }

    const wasEmpty = this.scheduledNodes.size === 0;
    this.scheduledNodes.add(node);
    if (wasEmpty) {
      handlers.onSpeakingChange(true);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('avery-speech-state', { detail: { speaking: true } }));
      }
    }

    node.onended = () => {
      this.scheduledNodes.delete(node);
      if (this.scheduledNodes.size === 0) {
        resetAudioTelemetry();
        this.wordTimeline = [];
        this.lastWord = '';
        handlers.onSpeakingChange(false);
        handlers.onAudioLevel(0, '');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('avery-speech-state', { detail: { speaking: false } }));
        }
      }
    };

    node.start(this.nextStartTime);
    this.nextStartTime += buf.duration;
  }

  clearOutputQueue(handlers?: LiveSessionHandlers): void {
    this.pendingSuspendedPcm = [];
    this.stopFallbackAudio();
    for (const node of this.scheduledNodes) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.scheduledNodes.clear();
    this.wordTimeline = [];
    this.lastWord = '';
    this.transcriptCursorSec = 0;
    resetAudioTelemetry();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
    handlers?.onSpeakingChange(false);
    handlers?.onAudioLevel(0, '');
  }

  disconnect(): void {
    this.active = false;
    this.activeHandlers = null;
    cancelAnimationFrame(this.levelRaf);
    this.clearOutputQueue();
    if (this.processor) {
      this.processor.disconnect();
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    if (this.inputMuteGain) {
      this.inputMuteGain.disconnect();
      this.inputMuteGain = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.inputCtx) {
      this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
    this.outputGain = null;
    this.outputAnalyser = null;
  }
}
