import React, { useState, useEffect } from 'react';
import { Mic, MicOff, Sparkles, X, CheckCircle2, ArrowRight, RefreshCw, Volume2, ShieldCheck } from 'lucide-react';

interface VoiceCommandModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToTab: (tab: string) => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export default function VoiceCommandModal({ isOpen, onClose, onNavigateToTab, showToast }: VoiceCommandModalProps) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [statusText, setStatusText] = useState('Click microphone or speak to initiate voice command...');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setIsListening(false);
      setTranscript('');
    }
  }, [isOpen]);

  const handleSimulateVoiceCommand = (cmd: string) => {
    setTranscript(cmd);
    setIsListening(false);
    setIsProcessing(true);
    setStatusText(`Processing Voice Command: "${cmd}"...`);

    setTimeout(() => {
      setIsProcessing(false);
      const lower = cmd.toLowerCase();

      if (lower.includes('cash out') || lower.includes('withdraw') || lower.includes('manulife')) {
        showToast('Voice Command Approved: Navigating to Banking & Cashout Hub...', 'success');
        onNavigateToTab('interac-hub');
        window.location.hash = '#/banking';
      } else if (lower.includes('card') || lower.includes('google pay')) {
        showToast('Voice Command Approved: Navigating to Visa & Mastercard Cards Hub...', 'success');
        onNavigateToTab('card');
        window.location.hash = '#/card';
      } else if (lower.includes('secrets') || lower.includes('keys')) {
        showToast('Voice Command Approved: Opening Secrets & Enclave Registry...', 'success');
        onNavigateToTab('secrets-manager');
        window.location.hash = '#/secrets';
      } else if (lower.includes('trade') || lower.includes('buy') || lower.includes('sell')) {
        showToast('Voice Command Approved: Opening Spot Trading Desk...', 'success');
        onNavigateToTab('trade');
        window.location.hash = '#/trade';
      } else {
        showToast(`Voice Command Processed: "${cmd}" executed via Sovereign AI Engine.`, 'success');
      }

      onClose();
    }, 1200);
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
              <h3 className="text-base font-extrabold text-white">AI Executive Voice Command Hub</h3>
              <p className="text-xs text-slate-400">Gemini Speech-to-Intent Voice Engine</p>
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
              onClick={() => {
                setIsListening(!isListening);
                setStatusText(isListening ? 'Click microphone to speak...' : 'Listening to speech input...');
              }}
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

        {/* Preset Instant Voice Commands */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider block">
            Preset Executive Commands
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[
              'Cash out $500 to Manulife Bank',
              'Issue new virtual Visa card',
              'Show portfolio value and balances',
              'Open Secrets and Enclave Registry'
            ].map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => handleSimulateVoiceCommand(cmd)}
                className="p-2.5 bg-slate-950 hover:bg-slate-800/80 border border-slate-800 rounded-xl text-left text-xs font-medium text-slate-300 hover:text-white transition-all flex items-center justify-between group cursor-pointer"
              >
                <span className="truncate">{cmd}</span>
                <ArrowRight className="h-3.5 w-3.5 text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
