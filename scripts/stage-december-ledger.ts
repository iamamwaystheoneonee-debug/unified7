// Offline staging only after reconciliation. Uses the existing secure environment.
// tsx scripts/stage-december-ledger.ts SOURCE INDEPENDENTLY_APPROVED_SHA256 NEW_PRIVATE_DIRECTORY
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

function requireCheck(ok: unknown) {
  if (!ok) throw new Error('stop');
}

try {
  process.umask(0o077);
  const [, , source, digest, directory] = process.argv;
  requireCheck(fs.lstatSync(source).isFile() && /^[a-f0-9]{64}$/.test(digest));
  const raw = fs.readFileSync(source);
  requireCheck(createHash('sha256').update(raw).digest('hex') === digest);
  const plaintext = raw.toString('utf8');
  requireCheck(Buffer.from(plaintext).equals(raw));
  const state = JSON.parse(plaintext);
  for (const [name, count] of Object.entries({ users: 1, wallets: 1, accounts: 3, assets: 3389, transactions: 0, auditLogs: 0 })) {
    requireCheck(Array.isArray(state[name]) && state[name].length === count);
  }
  requireCheck(Array.isArray(state.yieldDestinations) && typeof state.owner === 'object');
  const user = state.users[0], wallet = state.wallets[0];
  requireCheck(state.owner && user.id && wallet.id && user.id === wallet.userId && Number.isFinite(wallet.balance));
  requireCheck(user.passwordHash && user.salt && (!user.twoFactorEnabled || user.twoFactorSecret));
  const key = (process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '').trim();
  requireCheck(key.length >= 32);
  const ciphertext = EncryptedStorage.encrypt(plaintext, key);
  requireCheck(EncryptedStorage.decrypt(ciphertext, key) === plaintext);
  fs.mkdirSync(directory, { mode: 0o700 });
  const file = path.join(directory, 'candidate.enc');
  const fd = fs.openSync(file, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, ciphertext);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  const copy = fs.readFileSync(file, 'utf8');
  requireCheck(copy === ciphertext && EncryptedStorage.decrypt(copy, key) === plaintext);
  // The portable PostgreSQL importer accepts an envelope, not raw ciphertext.
  const sha256 = createHash('sha256').update(copy).digest('hex');
  const archivePath = path.join(directory, 'candidate.archive.json');
  const archive = JSON.stringify({ format: 'unified7-encrypted-ledger-v1', sha256, ciphertext: copy });
  const archiveFd = fs.openSync(archivePath, 'wx', 0o600);
  try {
    fs.writeFileSync(archiveFd, archive);
    fs.fsyncSync(archiveFd);
  } finally { fs.closeSync(archiveFd); }
  requireCheck(fs.readFileSync(archivePath, 'utf8') === archive);
  const dir = fs.openSync(directory, 'r');
  try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
  console.log('Verified encrypted staging copy only. No deployment performed.');
} catch {
  console.error('STOP: staging failed. Do not promote any output.');
  process.exitCode = 1;
}
