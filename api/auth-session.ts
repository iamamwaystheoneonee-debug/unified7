import { db } from '../src/db/ledger.js';
import { verifySessionToken } from '../src/lib/auth-security.js';
import { getActiveSession } from '../src/lib/session-registry.js';

export { activeSessions, revokedSessions } from '../src/lib/session-registry.js';

export function authenticateSession(req: any, res: any, next: any) {
  let token = '';
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').reduce((acc: Record<string, string>, c: string) => {
      const [name, ...valParts] = c.trim().split('=');
      if (name) {
        try {
          acc[name] = decodeURIComponent(valParts.join('='));
        } catch {
          // A malformed cookie is treated as absent; protected routes still fail closed.
          acc[name] = '';
        }
      }
      return acc;
    }, {});
    token = cookies['cb_session'] || '';
  }
  if (!token && req.headers.authorization) {
    const authParts = req.headers.authorization.split(' ');
    if (authParts[0] === 'Bearer' && authParts[1]) token = authParts[1];
  }
  if (!token) return next();

  // Resolve the secret at request time. Server startup loads Secret Manager
  // values after static module imports have already been evaluated.
  const jwtSecret = String(process.env.JWT_SECRET || '').trim();
  if (jwtSecret.length < 32) {
    return res.status(503).json({ error: 'AUTH_CONFIG_UNAVAILABLE', message: 'A configured production JWT secret is required.' });
  }

  try {
    const claims = verifySessionToken(token, jwtSecret);
    if (!claims) return next();

    const activeSession = getActiveSession(claims);
    if (!activeSession) return next();

    const users = db.execute('SELECT * FROM users WHERE id = ?', [claims.sub]) as any[];
    if (!Array.isArray(users) || users.length === 0) return next();
    const user = users[0];
    if (String(user.id) !== claims.sub || activeSession.userId !== claims.sub) return next();

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      sid: claims.sid,
      mfa: Boolean(activeSession.mfa && claims.mfa)
    };
  } catch {
    // Invalid tokens proceed as unauthenticated; protected handlers reject them.
  }
  next();
}
