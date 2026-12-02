export interface ActiveSession {
  userId: string;
  email: string;
  mfa: boolean;
  expiresAt: number;
}

export interface SessionIdentity {
  sid?: string;
  sub?: string;
}

/**
 * One process-local registry shared by the main server and API routers.
 * Sessions deliberately fail closed after a process restart; callers must
 * authenticate again rather than resurrecting a token without revocation state.
 */
export const activeSessions = new Map<string, ActiveSession>();
export const revokedSessions = new Set<string>();

export function getActiveSession(identity: SessionIdentity): ActiveSession | null {
  const sessionId = String(identity.sid || '').trim();
  const userId = String(identity.sub || '').trim();
  if (!sessionId || !userId || revokedSessions.has(sessionId)) return null;

  const session = activeSessions.get(sessionId);
  if (!session) return null;
  if (!Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now()) {
    activeSessions.delete(sessionId);
    return null;
  }
  if (session.userId !== userId) return null;
  return session;
}
