// Offline only. Exercise the real file adapter on a disposable encrypted copy.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

function contains(before: any, after: any): boolean {
  if (before === null || typeof before !== 'object') return Object.is(before, after);
  if (!after || typeof after !== 'object' || Array.isArray(before) !== Array.isArray(after)) return false;
  if (Array.isArray(before) && before.length !== after.length) return false;
  return Object.keys(before).every(k => Object.hasOwn(after, k) && contains(before[k], after[k]));
}

function verify() {
  process.umask(0o077);
  const [, , source, approved] = process.argv;
  const key = (process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '').trim();
  if (key.length < 32 || !fs.lstatSync(source).isFile()) throw Error();
  const copy = fs.readFileSync(source, 'utf8');
  const plaintext = EncryptedStorage.decrypt(copy, key);
  if (!plaintext || createHash('sha256').update(plaintext).digest('hex') !== approved) throw Error();
  const original = JSON.parse(plaintext);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'u7-compat-'));
  try {
    const file = path.join(dir, 'candidate.enc');
    fs.writeFileSync(file, copy, { flag: 'wx', mode: 0o600 });
    const code = `
      import { db } from './src/db/ledger.ts';
      if (!db.getIntegrityReport().ok) process.exit(20);
      db.beginTransaction();
      db.commit();
    `;
    for (let pass = 0; pass < 2; pass++) {
      const result = spawnSync(process.execPath, ['--import','tsx','--input-type=module','-e',code], {
        cwd: new URL('../', import.meta.url), timeout: 30000, stdio: 'ignore',
        env: { PATH: process.env.PATH, NODE_ENV: 'test', HOME: dir, TMPDIR: dir,
          DISABLE_DEFAULT_OWNER_BOOTSTRAP: 'true', SOVEREIGN_DB_FILE_PATH: file, SOVEREIGN_DB_ENCRYPTION_KEY: key }
      });
      if (result.status !== 0) throw Error();
      const after = JSON.parse(EncryptedStorage.decrypt(fs.readFileSync(file,'utf8'),key) || 'null');
      if (!contains(original, after)) {
        for (const section of ['owner','accounts','assets','users','wallets','transactions','auditLogs','bankAccounts','yieldDestinations']) {
          if (Object.hasOwn(original,section) && !contains(original[section],after?.[section])) console.error('Changed or lost section',section);
        }
        throw Error();
      }
    }
    if (fs.readFileSync(source, 'utf8') !== copy) throw Error();
    console.log('Two isolated encrypted saves preserved all original fields and passed ledger integrity.');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

try { verify(); } catch { console.error('STOP: encrypted round-trip or integrity failure'); process.exitCode = 1; }
