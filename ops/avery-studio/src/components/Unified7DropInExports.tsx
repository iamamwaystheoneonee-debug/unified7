import React, { useEffect, useState } from 'react';
import { MessageSquare, Mic, Volume2, VolumeX, X } from 'lucide-react';
import { AveryBroadcastPortrait } from './AveryBroadcastPortrait';
import type { AvatarExpression, VisemeCode } from '../lib/avery-lipsync';

/**
 * Prop-compatible replacement for iamamwaystheoneonee-debug/unified7:
 * `src/components/AveryHumanAvatar.tsx`
 */
export type AvatarState = 'idle' | 'listening' | 'thinking' | 'talking';

export interface Unified7HumanAvatarProps {
  state?: AvatarState;
  size?: 'sm' | 'md' | 'lg' | 'full';
  interactive?: boolean;
  onInteract?: () => void;
}

const SIZE_CLASSES: Record<NonNullable<Unified7HumanAvatarProps['size']>, string> = {
  sm: 'w-14 h-14 rounded-full',
  md: 'w-44 h-56 rounded-xl',
  lg: 'w-72 h-96 rounded-2xl',
  full: 'w-full h-full',
};

export const Unified7HumanAvatar: React.FC<Unified7HumanAvatarProps> = ({
  state = 'idle',
  size = 'md',
  interactive = true,
  onInteract,
}) => {
  const [liveViseme, setLiveViseme] = useState<VisemeCode>('rest');
  const [externalSpeaking, setExternalSpeaking] = useState(false);

  useEffect(() => {
    const onViseme = (ev: Event) => {
      const detail = (ev as CustomEvent<{ viseme?: VisemeCode }>).detail;
      if (detail?.viseme) setLiveViseme(detail.viseme);
    };
    const onSpeech = (ev: Event) => {
      const detail = (ev as CustomEvent<{ speaking?: boolean }>).detail;
      setExternalSpeaking(Boolean(detail?.speaking));
    };
    window.addEventListener('avery-viseme-event', onViseme);
    window.addEventListener('avery-speech-state', onSpeech);
    return () => {
      window.removeEventListener('avery-viseme-event', onViseme);
      window.removeEventListener('avery-speech-state', onSpeech);
    };
  }, []);

  const mappedMode: AvatarExpression =
    state === 'talking' || externalSpeaking ? 'speaking' : state;
  const syntheticAmp =
    mappedMode === 'speaking'
      ? liveViseme === 'rest' || liveViseme === 'PP'
        ? 0.08
        : 0.65
      : 0;

  return (
    <div className={`relative overflow-hidden ${SIZE_CLASSES[size]}`}>
      <AveryBroadcastPortrait
        mode={mappedMode}
        audioLevel={syntheticAmp}
        activeWord=""
        compact
        onInteract={interactive ? onInteract : undefined}
      />
    </div>
  );
};

/**
 * Prop-compatible replacement for iamamwaystheoneonee-debug/unified7:
 * `src/components/AveryFloatingWidget.tsx`
 */
export interface Unified7FloatingWidgetProps {
  onOpenAssistant: () => void;
  onOpenVoiceModal: () => void;
  onQuickGreet?: () => void;
  onStopSpeech?: () => void;
}

export const Unified7FloatingWidget: React.FC<Unified7FloatingWidgetProps> = ({
  onOpenAssistant,
  onOpenVoiceModal,
  onQuickGreet,
  onStopSpeech,
}) => {
  const [avatarState, setAvatarState] = useState<AvatarState>('idle');
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const handleSpeechState = (e: Event) => {
      const custom = e as CustomEvent<{ speaking?: boolean }>;
      setAvatarState(custom.detail?.speaking ? 'talking' : 'idle');
    };
    window.addEventListener('avery-speech-state', handleSpeechState);
    return () => window.removeEventListener('avery-speech-state', handleSpeechState);
  }, []);

  const isTalking = avatarState === 'talking';

  return (
    <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-2.5">
      {isExpanded && (
        <div className="bg-[#12151C] border border-white/15 p-3 rounded-xl text-[#F3F1EC] shadow-2xl space-y-2 text-xs w-56">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-semibold text-[#D4A373]">Avery AI Guide</span>
            <button
              type="button"
              onClick={() => setIsExpanded(false)}
              className="text-[#9BA1AC] hover:text-[#F3F1EC] p-1 rounded-md"
              aria-label="Close Avery controls"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsExpanded(false);
              onOpenAssistant();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#1A1E28] hover:bg-[#232936] text-[#F3F1EC] font-medium transition-colors"
          >
            <MessageSquare className="w-4 h-4 text-[#D4A373]" />
            Open Avery Intelligence
          </button>
          <button
            type="button"
            onClick={() => {
              setIsExpanded(false);
              onOpenVoiceModal();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#1A1E28] hover:bg-[#232936] text-[#F3F1EC] font-medium transition-colors"
          >
            <Mic className="w-4 h-4 text-[#D4A373]" />
            Live Voice Conversation
          </button>
          {(onQuickGreet || onStopSpeech) && (
            <button
              type="button"
              onClick={() => {
                if (isTalking) onStopSpeech?.();
                else onQuickGreet?.();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#1A1E28] hover:bg-[#232936] text-[#F3F1EC] font-medium transition-colors"
            >
              {isTalking ? (
                <VolumeX className="w-4 h-4 text-amber-300" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
              {isTalking ? 'Stop Avery Speech' : 'Avery Voice Greeting'}
            </button>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        aria-label="Avery AI Assistant"
        className="w-16 h-16 rounded-full bg-[#12151C] border-2 border-[#D4A373]/60 hover:border-[#D4A373] shadow-2xl flex items-center justify-center p-0.5 cursor-pointer transition-transform hover:scale-105"
      >
        <Unified7HumanAvatar state={avatarState} size="sm" interactive={false} />
      </button>
    </div>
  );
};
