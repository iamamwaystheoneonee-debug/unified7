import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateSessionId, signSessionToken } from '../src/lib/auth-security.js';

async function main() {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalDbPath = process.env.SOVEREIGN_DB_FILE_PATH;
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'unified7-auth-session-registry-'));
  const dbPath = path.join(tempRoot, 'database.json');
  let originalExecute: any;

  try {
    process.env.NODE_ENV = 'test';
    process.env.SOVEREIGN_DB_FILE_PATH = dbPath;
    delete process.env.JWT_SECRET;
    fs.writeFileSync(dbPath, JSON.stringify({
      users: [], wallets: [], transactions: [], auditLogs: [], bankAccounts: [], yieldDestinations: []
    }), 'utf8');

    const { db } = await import('../src/db/ledger.js');
    originalExecute = (db as any).execute;
    (db as any).execute = (_sql: string, params: any[]) => [{
      id: String(params?.[0] || ''),
      email: 'owner@example.test',
      name: 'Core Test Owner'
    }];

    const registry = await import('../src/lib/session-registry.js');
    const auth = await import('../api/auth-session.js');
    assert.strictEqual(auth.activeSessions, registry.activeSessions, 'API middleware must use the shared server session map.');
    assert.strictEqual(auth.revokedSessions, registry.revokedSessions, 'API middleware must use the shared revocation set.');

    const sessionId = generateSessionId();
    const jwtSecret = 'core-test-jwt-secret-0123456789abcdef';
    const token = signSessionToken({
      sub: 'user-core-test',
      email: 'owner@example.test',
      sid: sessionId,
      mfa: true
    }, jwtSecret, 60);

    // The middleware module was imported before JWT_SECRET existed. It must
    // resolve the value at request time after startup secret loading.
    process.env.JWT_SECRET = jwtSecret;
    registry.activeSessions.set(sessionId, {
      userId: 'user-core-test',
      email: 'owner@example.test',
      mfa: true,
      expiresAt: Date.now() + 60_000
    });

    const invoke = () => {
      const req: any = { headers: { authorization: 'Bearer ' + token } };
      const res: any = {
        statusCode: 0,
        body: null,
        status(code: number) { this.statusCode = code; return this; },
        json(body: any) { this.body = body; return this; }
      };
      let nextCalled = false;
      auth.authenticateSession(req, res, () => { nextCalled = true; });
      return { req, res, nextCalled };
    };

    const valid = invoke();
    assert.equal(valid.nextCalled, true, 'Valid shared session should pass middleware.');
    assert.equal(valid.req.user?.id, 'user-core-test', 'Authenticated user id should be bound to the signed subject.');
    assert.equal(valid.req.user?.mfa, true, 'MFA state should come from the active session and signed claim.');

    registry.revokedSessions.add(sessionId);
    const revoked = invoke();
    assert.equal(revoked.nextCalled, true);
    assert.equal(revoked.req.user, undefined, 'Revoked sessions must not authenticate.');

    registry.revokedSessions.delete(sessionId);
    registry.activeSessions.set(sessionId, {
      userId: 'different-user',
      email: 'other@example.test',
      mfa: true,
      expiresAt: Date.now() + 60_000
    });
    const mismatched = invoke();
    assert.equal(mismatched.req.user, undefined, 'A session id bound to another user must not authenticate.');

    registry.activeSessions.set(sessionId, {
      userId: 'user-core-test',
      email: 'owner@example.test',
      mfa: true,
      expiresAt: Date.now() - 1
    });
    const expired = invoke();
    assert.equal(expired.req.user, undefined, 'Expired sessions must not authenticate.');

    registry.activeSessions.delete(sessionId);
    const missing = invoke();
    assert.equal(missing.req.user, undefined, 'Tokens without a live process session must fail closed after restart.');
    assert.equal(missing.res.statusCode, 0, 'Invalid sessions remain unauthenticated for protected handlers to reject.');
    const malformedCookieReq: any = { headers: { cookie: 'cb_session=%E0%A4%A' } };
    const malformedCookieRes: any = {
      statusCode: 0,
      body: null,
      status(code: number) { this.statusCode = code; return this; },
      json(body: any) { this.body = body; return this; }
    };
    let malformedCookieNextCalled = false;
    auth.authenticateSession(malformedCookieReq, malformedCookieRes, () => { malformedCookieNextCalled = true; });
    assert.equal(malformedCookieNextCalled, true, 'Malformed cookies must proceed as unauthenticated, not throw.');
    assert.equal(malformedCookieReq.user, undefined, 'Malformed cookies must never authenticate.');
    assert.equal(malformedCookieRes.statusCode, 0, 'The middleware leaves rejection to the protected route.');

    console.log('PASS: shared session registry, late-bound JWT secret, user binding, revocation, and restart fail-closed behavior.');
  } finally {
    if (originalExecute) {
      try {
        const { db } = await import('../src/db/ledger.js');
        (db as any).execute = originalExecute;
      } catch { /* isolated test process */ }
    }
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = originalNodeEnv;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = originalJwtSecret;
    if (originalDbPath === undefined) delete process.env.SOVEREIGN_DB_FILE_PATH; else process.env.SOVEREIGN_DB_FILE_PATH = originalDbPath;
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
