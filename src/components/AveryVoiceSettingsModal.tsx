import React, { useState, useEffect } from 'react';
import { Settings, X, Volume2, Check } from 'lucide-react';
import {
  AveryPersona,
  AveryVoiceSettings,
  loadAveryVoiceSettings,
  saveAveryVoiceSettings,
  speakWithAvery,
  stopAverySpeech
} from '../lib/avery-voice-engine';
import { averyAudioEffects } from '../lib/avery-audio-effects';

interface AveryVoiceSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string, type: 'success' | 'info' | 'error') => void;
}

export default function AveryVoiceSettingsModal({
  isOpen,
  onClose,
  showToast
}: AveryVoiceSettingsModalProps) {
  const [settings, setSettings] = useState<AveryVoiceSettings>(() => loadAveryVoiceSettings());
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const updateVoices = () => {
        const voices = window.speechSynthesis.getVoices();
        setAvailableVoices(voices);
      };
      updateVoices();
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
  }, []);

  if (!isOpen) return null;

  const handlePersonaChange = (persona: AveryPersona) => {
    const updated = { ...settings, persona };
    setSettings(updated);
    saveAveryVoiceSettings(updated);
    averyAudioEffects.playResponseChime();
    showToast(`Avery persona changed to ${persona}.`, 'success');
  };

  const handleRateChange = (rate: number) => {
    const updated = { ...settings, rate };
    setSettings(updated);
    saveAveryVoiceSettings(updated);
  };

  const handleVoiceChange = (voiceName: string) => {
    const updated = { ...settings, preferredVoiceName: voiceName };
    setSettings(updated);
    saveAveryVoiceSettings(updated);
    averyAudioEffects.playResponseChime();
    showToast('Avery voice preference updated.', 'info');
  };

  const testVoiceSample = () => {
    stopAverySpeech();
    averyAudioEffects.playResponseChime();
    speakWithAvery('Hello, I am Avery. Here is a sample of my voice playback.', {
      persona: settings.persona,
      rate: settings.rate,
      preferredVoiceName: settings.preferredVoiceName
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-indigo-500/30 rounded-3xl max-w-md w-full p-6 text-white shadow-2xl space-y-5 relative animate-fadeIn">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-xl border border-indigo-500/30">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Avery Voice & Persona</h3>
              <p className="text-xs text-slate-400">Customize vocal tone, speed, and speech engine</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Vocal Persona Presets */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Vocal Persona
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(['warm', 'professional', 'energetic'] as AveryPersona[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handlePersonaChange(p)}
                className={`py-2 px-3 rounded-xl text-xs font-semibold capitalize border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  settings.persona === p
                    ? 'bg-indigo-600 border-indigo-400 text-white shadow-md'
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                {settings.persona === p && <Check className="w-3.5 h-3.5" />}
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Speech Speed Rate Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-300">Speech Rate</span>
            <span className="text-indigo-400 font-mono">{settings.rate.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.8"
            max="1.2"
            step="0.02"
            value={settings.rate}
            onChange={(e) => handleRateChange(parseFloat(e.target.value))}
            className="w-full accent-indigo-500 bg-slate-800 h-2 rounded-lg cursor-pointer"
          />
        </div>

        {/* Voice Selection Dropdown */}
        {availableVoices.length > 0 && (
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Speech Synthesis Voice
            </label>
            <select
              value={settings.preferredVoiceName}
              onChange={(e) => handleVoiceChange(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-hidden focus:border-indigo-500"
            >
              <option value="">Default (Best Natural Female Voice)</option>
              {availableVoices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Test Speech Sample */}
        <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={testVoiceSample}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors cursor-pointer shadow-lg"
          >
            <Volume2 className="w-4 h-4" />
            Test Voice Sample
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
