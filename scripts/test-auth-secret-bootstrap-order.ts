import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signSessionToken } from '../src/lib/auth-security.ts';

const originalEnv = {
  JWT_SECRET: process.env.JWT_SECRET,
  NODE_ENV: process.env.NODE_ENV,
  SOVEREIGN_DB_FILE_PATH: process.env.SOVEREIGN_DB_FILE_PATH
};
const tempDirectory = mkdtempSync(join(tmpdir(), 'unified7-auth-bootstrap-'));
process.env.NODE_ENV = 'test';
process.env.SOVEREIGN_DB_FILE_PATH = join(tempDirectory, 'ledger.json');
delete process.env.JWT_SECRET;

try {
  const { authenticateSession } = await import('../api/auth-session.ts');
  const runtimeSecret = 'runtime-loaded-jwt-secret-32-chars-minimum';
  process.env.JWT_SECRET = runtimeSecret;

  const token = signSessionToken({ sub: 'bootstrap-order-regression-user' }, runtimeSecret);
  let nextCalled = false;
  let statusCode: number | undefined;

  authenticateSession(
    { headers: { authorization: `Bearer ${token}` } },
    {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json() {
        return this;
      }
    },
    () => { nextCalled = true; }
  );

  assert.equal(statusCode, undefined, 'A runtime-loaded JWT secret must not produce AUTH_CONFIG_UNAVAILABLE.');
  assert.equal(nextCalled, true, 'Middleware should accept a valid token signed with the runtime-loaded secret.');
  console.log('JWT secret bootstrap-order regression test passed.');
} finally {
  for (const [name, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(tempDirectory, { recursive: true, force: true });
}
