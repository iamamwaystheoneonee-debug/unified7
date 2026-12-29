import React from 'react';
import AveryHumanAvatar, { AvatarState } from './AveryHumanAvatar';

export type AssistantAvatarMode = 'idle' | 'listening' | 'thinking' | 'speaking';

interface AssistantAvatarProps {
  mode: AssistantAvatarMode;
  speechPulse?: number;
}

export function AssistantAvatar({ mode }: AssistantAvatarProps) {
  const avatarState: AvatarState = mode === 'speaking' ? 'talking' : mode;

  const label = mode === 'listening'
    ? 'Listening'
    : mode === 'thinking'
      ? 'Preparing a response'
      : mode === 'speaking'
        ? 'Speaking'
        : 'Ready';

  return (
    <div
      className={`u7-assistant-avatar u7-assistant-avatar--${mode} relative flex items-center justify-center`}
      role="img"
      aria-label={`Avery AI assistant: ${label.toLowerCase()}`}
    >
      <AveryHumanAvatar state={avatarState} size="md" />
    </div>
  );
}
