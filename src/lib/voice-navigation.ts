export type VoiceNavigationTab = 'dashboard' | 'copilot' | 'trade' | 'interac-hub' | 'card' | 'secrets-manager' | 'history' | 'api' | 'profile';

const NAVIGATION_COMMANDS: ReadonlyArray<{ phrases: readonly string[]; tab: VoiceNavigationTab }> = [
  { phrases: ['open portfolio', 'show portfolio', 'go to portfolio', 'open assets'], tab: 'dashboard' },
  { phrases: ['open assistant', 'open copilot', 'go to copilot'], tab: 'copilot' },
  { phrases: ['open trading', 'open trade', 'go to trading'], tab: 'trade' },
  { phrases: ['open banking', 'open interac', 'go to banking'], tab: 'interac-hub' },
  { phrases: ['open cards', 'open card hub', 'go to cards'], tab: 'card' },
  { phrases: ['open secrets', 'open secrets manager', 'go to secrets'], tab: 'secrets-manager' },
  { phrases: ['open transactions', 'show transactions', 'open history'], tab: 'history' },
  { phrases: ['open security permissions', 'review security permissions', 'open developer hub'], tab: 'api' },
  { phrases: ['open profile', 'open settings', 'go to settings'], tab: 'profile' },
];

/** Match explicit navigation requests only; voice cannot authorize or perform account actions. */
export function resolveVoiceNavigation(transcript: string): VoiceNavigationTab | null {
  const command = transcript.trim().toLowerCase().replace(/[.!?]+$/g, '').replace(/\s+/g, ' ');
  if (!command) return null;

  for (const { phrases, tab } of NAVIGATION_COMMANDS) {
    if (phrases.includes(command)) return tab;
  }
  return null;
}
