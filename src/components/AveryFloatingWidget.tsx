import React, { useState, useEffect } from 'react';
import { Mic, MicOff, MessageSquare, Volume2, VolumeX, Sparkles, X } from 'lucide-react';
import AveryHumanAvatar, { AvatarState } from './AveryHumanAvatar';
import { speakWithAvery, stopAverySpeech } from '../lib/avery-voice-engine';

interface AveryFloatingWidgetProps {
  onOpenAssistant: () => void;
  onOpenVoiceModal: () => void;
}

export default function AveryFloatingWidget({
  onOpenAssistant,
  onOpenVoiceModal
}: AveryFloatingWidgetProps) {
  const [avatarState, setAvatarState] = useState<AvatarState>('idle');
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const handleSpeechState = (e: Event) => {
      const custom = e as CustomEvent<{ speaking: boolean }>;
      if (custom.detail?.speaking) {
        setAvatarState('talking');
        setIsVoiceActive(true);
      } else {
        setAvatarState('idle');
        setIsVoiceActive(false);
      }
    };

    window.addEventListener('avery-speech-state', handleSpeechState);
    return () => window.removeEventListener('avery-speech-state', handleSpeechState);
  }, []);

  async function readLatestReceipt() {
    const session = () => sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token');
    const token = session();
    if (!token) return;
    try {
      const response = await fetch('/api/assets/eth-receipts', {
        headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', redirect: 'error'
      });
      if (!response.ok) throw new Error();
      const { receipts } = await response.json();
      if (session() !== token) return;
      if (!receipts.length) return speakWithAvery('No Ethereum receipts have synced yet.', {});
      const block = Number(receipts[0].block);
      if (!Number.isSafeInteger(block) || block < 1) throw new Error();
      speakWithAvery('Your latest synced Ethereum transaction succeeded and finalized in block ' + block + '.', {});
    } catch {
      if (session() === token) speakWithAvery('I could not check synced receipts.', {});
    }
  }

  const toggleQuickVoiceGreeting = () => {
    if (isVoiceActive) {
      stopAverySpeech();
      setAvatarState('idle');
    } else {
      setAvatarState('talking');
      speakWithAvery('Hi! I am Avery. How can I help with your UNIFIED7 workspace today?', {
        onStart: () => setAvatarState('talking'),
        onEnd: () => setAvatarState('idle'),
        onError: () => setAvatarState('idle')
      });
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-2.5">
      {/* Expanded Quick Options Menu */}
      {isExpanded && (
        <div className="bg-slate-900/90 border border-indigo-500/30 backdrop-blur-md p-3 rounded-2xl text-white shadow-2xl space-y-2 text-xs w-52 animate-fadeIn">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-bold text-indigo-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              Avery AI Controls
            </span>
            <button
              onClick={() => setIsExpanded(false)}
              className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={() => {
              setIsExpanded(false);
              onOpenAssistant();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 font-medium transition-colors"
          >
            <MessageSquare className="w-4 h-4 text-indigo-400" />
            Open Avery Intelligence
          </button>

          <button
            onClick={() => {
              setIsExpanded(false);
              onOpenVoiceModal();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors"
          >
            <Mic className="w-4 h-4 text-rose-400" />
            Voice Navigation
          </button>

          <button onClick={readLatestReceipt} className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700">
            Read latest Ethereum receipt aloud
          </button>

          <button
            onClick={toggleQuickVoiceGreeting}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-colors"
          >
            {isVoiceActive ? <VolumeX className="w-4 h-4 text-amber-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            {isVoiceActive ? 'Stop Avery Speech' : 'Avery Voice Greeting'}
          </button>
        </div>
      )}

      {/* Main Floating Trigger Button with Avery Face Avatar */}
      <div className="relative group">
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          aria-label="Avery AI Assistant"
          className="relative w-16 h-16 rounded-full bg-slate-900 border-2 border-indigo-500/50 hover:border-indigo-400 shadow-2xl flex items-center justify-center p-1 cursor-pointer transition-all hover:scale-105 active:scale-95"
        >
          <AveryHumanAvatar state={avatarState} size="sm" />

          {/* Pulse Ring when talking or active */}
          {avatarState === 'talking' && (
            <span className="absolute inset-0 rounded-full border-2 border-indigo-500 animate-ping opacity-75 pointer-events-none" />
          )}
          {avatarState === 'listening' && (
            <span className="absolute inset-0 rounded-full border-2 border-rose-500 animate-ping opacity-75 pointer-events-none" />
          )}
        </button>
      </div>
    </div>
  );
}
