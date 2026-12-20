import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const installer = readFileSync(new URL('./manage.mjs', import.meta.url), 'utf8');
const compose = readFileSync(new URL('./compose.yaml', import.meta.url), 'utf8');
const windowsInstaller = readFileSync(new URL('../windows/install.ps1', import.meta.url), 'utf8');
const windowsStart = readFileSync(new URL('../windows/start.ps1', import.meta.url), 'utf8');

for (const command of ['install', 'up', 'update', 'repair']) {
  assert.match(installer, new RegExp(`case '${command}'`), `missing ${command} command`);
}
assert.match(installer, /Node\.js 22 or newer is required/);
assert.match(installer, /docker', \['compose', 'version'\]/);
assert.match(installer, /docker', \['info'\]/);
assert.match(windowsInstaller, /docker info/);
assert.match(installer, /flag: 'wx'/, 'new secret configuration must not overwrite an existing file');
assert.match(installer, /will not replace existing secrets/);
assert.match(installer, /assertNoOrphanedLedgerVolume/);
assert.match(installer, /existing portable PostgreSQL volume was found but ops\/portable\/\.portable\.env is missing/);
assert.match(installer, /chmodSync\(envPath, 0o600\)/);
assert.match(installer, /spawnSync\('icacls'/);
assert.match(installer, /PORTABLE_SESSION_KEY/);
assert.match(installer, /U7_TRUST_SIGNING_PRIVATE_KEY_BASE64/);
assert.match(installer, /single-transaction/);
assert.match(installer, /await waitForApp\(\)/);
assert.match(installer, /\/api\/health/);
assert.match(installer, /process\.env\.PORTABLE_PORT \|\|/);
assert.match(windowsStart, /\$port = \$env:PORTABLE_PORT/);
assert.match(windowsStart, /PORTABLE_PORT=\(\\d\+\)/);
assert.match(windowsStart, /Start-Process "http:\/\/127\.0\.0\.1:\$port"/);
const context = readFileSync(new URL('./Dockerfile.dockerignore', import.meta.url), 'utf8');
assert.ok(context.includes('!api/**/*.ts'));
assert.ok(context.includes('src/db/**\n!src/db/*.ts'));
assert.match(compose, /ledger_db:\r?\n/);
assert.doesNotMatch(installer, /'down', '-v'/, 'installer must not delete volumes');
assert.doesNotMatch(installer, /'volume', 'rm'/, 'installer must not delete database volumes');

console.log('Portable installer static checks passed.');
