import assert from 'node:assert/strict';
import fs from 'node:fs';

const serverSource = fs.readFileSync('server.ts', 'utf8');
const appSource = fs.readFileSync('src/App.tsx', 'utf8');

assert.equal(
  serverSource.includes("app.post('/api/auth/auto-login'"),
  false,
  'The unauthenticated auto-login endpoint must not exist.'
);
assert.equal(
  serverSource.includes('ENABLE_DEV_AUTO_LOGIN'),
  false,
  'A deployment flag must not re-enable the auto-login backdoor.'
);
assert.equal(
  appSource.includes('/api/auth/auto-login'),
  false,
  'The browser must not request automatic owner login.'
);

console.log('PASS: automatic owner login is removed from server and client.');
