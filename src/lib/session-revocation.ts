import { postgresSessionRevoked } from '../db/postgres-ledger.js';

const revokedSessionIds = new Set<string>();

export function revokeSessionId(sessionId: string): void {
  const sid = String(sessionId || '').trim();
  if (sid) revokedSessionIds.add(sid);
}

export function isSessionIdRevoked(sessionId: string): boolean {
  const sid = String(sessionId || '').trim();
  if (!sid) return true;
  if (revokedSessionIds.has(sid)) return true;
  if (process.env.SOVEREIGN_LEDGER_BACKEND !== 'postgres') return false;
  return postgresSessionRevoked(sid);
}
