import React, { useEffect, useRef } from 'react';
import { wordMotion } from '../lib/avery-mouth.mjs';
import { AveryModel } from './AveryModel';

export type AssistantAvatarMode = 'idle' | 'listening' | 'thinking' | 'speaking';

interface AssistantAvatarProps {
  mode: AssistantAvatarMode;
  speechPulse: number;
  spokenWord?: string;
}

export function AssistantAvatar({ mode, speechPulse, spokenWord }: AssistantAvatarProps) {
  const mouth = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = mouth.current;
    if (mode !== 'speaking' || !spokenWord || !el?.animate) return;
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (media?.matches) return;
    const motion = wordMotion(spokenWord);
    if (!motion) return;
    const animation = el.animate(motion.frames, { duration: motion.duration, fill: 'forwards' });
    const cancel = () => animation.cancel();
    media?.addEventListener?.('change', cancel);
    return () => {
      media?.removeEventListener?.('change', cancel);
      cancel();
    };
  }, [mode, speechPulse, spokenWord]);

  const label = mode === 'listening'
    ? 'Listening'
    : mode === 'thinking'
      ? 'Preparing a response'
      : mode === 'speaking'
        ? 'Speaking'
        : 'Ready';

  return <AveryModel mode={mode} speechPulse={speechPulse} fallback={(
    <div
      className={`u7-assistant-avatar u7-assistant-avatar--${mode}`}
      role="img"
      aria-label={`Avery AI assistant: ${label.toLowerCase()}`}
    >
      <span className="u7-assistant-avatar__aura" />
      <div className="u7-assistant-avatar__photo-frame" aria-hidden="true">
        <img
          src="/avery-avatar.png"
          alt=""
          className="u7-assistant-avatar__photo"
          fetchPriority="high"
        />
        <span className="u7-assistant-avatar__blink u7-assistant-avatar__blink--left" />
        <span className="u7-assistant-avatar__blink u7-assistant-avatar__blink--right" />
        <span
          ref={mouth}
          key={mode === 'speaking' ? speechPulse : 'rest'}
          className="u7-assistant-avatar__mouth"
        />
        <span className="u7-assistant-avatar__portrait-glow" />
      </div>
      <span className="u7-assistant-avatar__status" aria-hidden="true" />
    </div>
  )}/>;
}
