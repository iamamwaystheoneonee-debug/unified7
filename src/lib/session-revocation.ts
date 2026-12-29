import { postgresSessionRevoked } from '../db/postgres-ledger.js';

// All owner-session routers share the same local and persisted logout state.
export const revokedSessions = new Set<string>();

export function persistentSessionsEnabled(): boolean {
  return process.env.SOVEREIGN_LEDGER_BACKEND === 'postgres';
}

export function isSessionRevoked(sid: string): boolean {
  return revokedSessions.has(sid) || (persistentSessionsEnabled() && postgresSessionRevoked(sid));
}
