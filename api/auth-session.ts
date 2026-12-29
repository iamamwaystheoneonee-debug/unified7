import { db } from '../src/db/ledger.js';
import { verifySessionToken } from '../src/lib/auth-security.js';

function getJwtSecret(): string {
  // Resolve at request time: server startup loads Secrets Manager values after
  // static module imports have already been evaluated.
  return String(process.env.JWT_SECRET || '').trim();
}

// Shared in-memory session revocation registry, preserved across middleware imports.
export const activeSessions = new Set<string>();

// Server-owned marker for requests already authenticated by the main app's
// canonical session verifier and current account lookup. Never derived from headers.
export const CANONICAL_READ_SESSION_AUTHENTICATED = Symbol('canonical-read-session-authenticated');

export function authenticateSession(req: any, res: any, next: any) {
  if (req[CANONICAL_READ_SESSION_AUTHENTICATED] === true && req.user?.id) return next();
  // Explicit bearer credentials take precedence over stale browser cookies.
  const authorization = String(req.headers.authorization || '');
  const bearer = /^Bearer\s+(\S+)$/i.exec(authorization);
  let token = bearer?.[1] || '';
  if (!token && req.headers.cookie) {
    for (const part of String(req.headers.cookie).split(';')) {
      const [name, ...value] = part.trim().split('=');
      if (name === 'cb_session') {
        try { token = decodeURIComponent(value.join('=')); } catch { token = ''; }
        break;
      }
    }
  }
  if (!token) return next();
  const jwtSecret = getJwtSecret();
  if (jwtSecret.length < 32) {
    return res.status(503).json({ error: 'AUTH_CONFIG_UNAVAILABLE', message: 'A configured production JWT secret is required.' });
  }
  try {
    const claims = verifySessionToken(token, jwtSecret);
    if (!claims) return next();
    if (claims.sid && !activeSessions.has(claims.sid)) return next();
    const users = db.execute('SELECT * FROM users WHERE id = ?', [claims.sub]);
    if (!users || users.length === 0) return next();
    const user = users[0];
    req.user = { id: user.id, email: user.email, name: user.name, mfa: claims.mfa };
  } catch {
    // Invalid tokens proceed as unauthenticated; protected handlers reject them.
  }
  next();
}
