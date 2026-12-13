import React from 'react';
import { AveryModel } from './AveryModel';

export type AssistantAvatarMode = 'idle' | 'listening' | 'thinking' | 'speaking';

interface AssistantAvatarProps {
  mode: AssistantAvatarMode;
  speechPulse: number;
}

export function AssistantAvatar({ mode, speechPulse }: AssistantAvatarProps) {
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
          key={mode === 'speaking' ? speechPulse : 'rest'}
          className="u7-assistant-avatar__mouth"
        />
        <span className="u7-assistant-avatar__portrait-glow" />
      </div>
      <span className="u7-assistant-avatar__status" aria-hidden="true" />
    </div>
  )}/>;
}
