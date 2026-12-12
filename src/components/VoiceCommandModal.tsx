import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Sparkles, X, ShieldCheck } from 'lucide-react';
import { resolveVoiceNavigation } from '../lib/voice-navigation';

interface VoiceCommandModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToTab: (tab: string) => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

interface VoiceRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export default function VoiceCommandModal({ isOpen, onClose, onNavigateToTab, showToast }: VoiceCommandModalProps) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [statusText, setStatusText] = useState('Use the microphone to request a supported page.');
  const recognitionRef = useRef<VoiceRecognition | null>(null);

  useEffect(() => {
    if (!isOpen) {
      recognitionRef.current?.abort();
    }
    return () => recognitionRef.current?.abort();
  }, [isOpen]);

  const startListening = () => {
    const speechWindow = window as Window & {
      SpeechRecognition?: new () => VoiceRecognition;
      webkitSpeechRecognition?: new () => VoiceRecognition;
    };
    const SpeechRecognitionApi = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognitionApi) {
      setStatusText('Speech recognition is not supported by this browser. No command was processed.');
      showToast('Browser speech recognition is unavailable.', 'error');
      return;
    }

    const recognition = new SpeechRecognitionApi();
    recognitionRef.current = recognition;
    recognition.lang = 'en-CA';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => {
      setIsListening(true);
      setTranscript('');
      setStatusText('Listening. Only explicit page-navigation requests are accepted.');
    };
    recognition.onresult = (event) => {
      const heard = event.results[0]?.[0]?.transcript?.trim() ?? '';
      setTranscript(heard);
      const tab = resolveVoiceNavigation(heard);
      if (!tab) {
        setStatusText('That request is not a supported page-navigation command. No account action was taken.');
        showToast('Only explicit navigation commands are supported. No account action was taken.', 'info');
        return;
      }

      setStatusText('Navigation request recognized. Opening the requested page.');
      showToast('Opening the requested page. Voice cannot authorize financial or account actions.', 'info');
      onNavigateToTab(tab);
      onClose();
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      const message = event.error === 'not-allowed'
        ? 'Microphone permission was denied. No audio was processed.'
        : 'Speech recognition failed. No command was processed.';
      setStatusText(message);
      showToast(message, 'error');
    };
    recognition.onend = () => setIsListening(false);

    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setStatusText('Speech recognition could not start. No command was processed.');
      showToast('Speech recognition could not start.', 'error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-indigo-500/30 rounded-3xl max-w-lg w-full p-6 text-white shadow-2xl space-y-6 relative overflow-hidden animate-fadeIn">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-indigo-500/20 text-indigo-400 rounded-xl border border-indigo-500/30">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">Voice navigation</h3>
              <p className="text-xs text-slate-400">Browser speech recognition · navigation only</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Listening / Microphone Pulse Visual */}
        <div className="py-8 text-center space-y-4">
          <div className="relative inline-block">
            <button
              type="button"
              onClick={() => isListening ? recognitionRef.current?.stop() : startListening()}
              disabled={isListening}
              aria-label={isListening ? 'Listening for a navigation command' : 'Start voice navigation'}
              className={`w-20 h-20 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-xl ${
                isListening
                  ? 'bg-rose-600 text-white animate-pulse shadow-rose-600/50'
                  : 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:scale-105 text-white shadow-indigo-600/40'
              }`}
            >
              {isListening ? <Mic className="h-8 w-8 animate-bounce" /> : <MicOff className="h-8 w-8" />}
            </button>
            {isListening && (
              <span className="absolute -top-1 -right-1 flex h-4 w-4">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-4 w-4 bg-rose-500"></span>
              </span>
            )}
          </div>

          <p className="text-xs font-bold text-slate-300 max-w-sm mx-auto leading-relaxed">
            {statusText}
          </p>

          {transcript && (
            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-2xl text-xs font-mono text-indigo-300">
              "{transcript}"
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-slate-800 pt-4 text-xs text-slate-300">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <p>Try “open portfolio” or “open transactions.” Voice is not an authorization method and cannot move funds, place trades, issue cards, or change settings.</p>
          </div>
          <p className="text-[11px] text-slate-500">
            Your browser’s speech-recognition service may process microphone audio. Grant microphone permission only if you agree to your browser provider’s handling.
          </p>
        </div>
      </div>
    </div>
  );
}
