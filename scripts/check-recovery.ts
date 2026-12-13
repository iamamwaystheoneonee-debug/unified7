// Run offline with tsx scripts/check-recovery.ts FILE TRUSTED_SHA256
// For December, append --december-2026 APPROVED_PLAINTEXT_SHA256
// Run independently with the target environment's existing key.
// Never import the live ledger singleton, start services or write ledger data.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

function check() {
  const [, , file, expected] = process.argv;
  if (!file || !/^[a-f0-9]{64}$/i.test(expected || '')) return 'TRUSTED_DIGEST_REQUIRED';
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  let bytes: Buffer;
  try {
    if (!fs.fstatSync(fd).isFile()) return 'REGULAR_FILE_REQUIRED';
    bytes = fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (createHash('sha256').update(bytes).digest('hex') !== expected.toLowerCase()) return 'DIGEST_MISMATCH';
  const key = (process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '').trim();
  if (key.length < 32) return 'ORIGINAL_KEY_REQUIRED';
  const plain = EncryptedStorage.decrypt(bytes.toString('utf8'), key);
  if (plain === null) return 'AUTHENTICATED_DECRYPTION_FAILED';
  const december = process.argv[4] === '--december-2026';
  if (process.argv.length !== (december ? 6 : 4)) return 'INVALID_ARGUMENTS';
  if (december) {
    const approved = process.argv[5];
    if (!/^[a-f0-9]{64}$/i.test(approved)) return 'APPROVED_PLAINTEXT_DIGEST_REQUIRED';
    if (createHash('sha256').update(plain, 'utf8').digest('hex') !== approved.toLowerCase()) {
      return 'DECRYPTED_SOURCE_MISMATCH';
    }
  }
  const data = JSON.parse(plain);
  if (december) {
    for (const [name, count] of Object.entries({users: 1, wallets: 1, accounts: 3, assets: 3389, transactions: 0, auditLogs: 0})) {
      if (!Array.isArray(data?.[name]) || data[name].length !== count) return 'DECEMBER_PROFILE_MISMATCH';
    }
    if (!data.owner || typeof data.owner !== 'object') return 'OWNER_REQUIRED';
    if (!Array.isArray(data.yieldDestinations)) return 'INVALID_YIELD_DESTINATIONS';
    const user = data.users[0];
    if (!user?.passwordHash || !user.salt || (user.twoFactorEnabled && !user.twoFactorSecret)) return 'CREDENTIALS_INCOMPLETE';
  }
  const users = new Set<string>();
  for (const name of ['users', 'wallets', 'transactions']) {
    const rows = data?.[name];
    if (!Array.isArray(rows) || (!rows.length && !(december && name === 'transactions'))) return 'MISSING_OR_EMPTY_COLLECTION';
    const ids = name === 'users' ? users : new Set<string>();
    for (const row of rows) {
      if (typeof row?.id !== 'string' || !row.id.trim() || ids.has(row.id)) return 'INVALID_OR_DUPLICATE_ID';
      ids.add(row.id);
      if (name !== 'users' && !users.has(row.userId)) return 'UNKNOWN_OWNER';
      if (name === 'wallets' && !Number.isFinite(row.balance)) return 'INVALID_BALANCE';
      if (name === 'transactions' && !Number.isFinite(row.amount)) return 'INVALID_AMOUNT';
    }
  }
  console.log(JSON.stringify({ users: users.size, wallets: data.wallets.length, transactions: data.transactions.length }));
  return null;
}

try {
  const error = check();
  if (error) { console.error(error); process.exitCode = 1; }
} catch {
  console.error('READ_OR_PARSE_FAILED');
  process.exitCode = 1;
}
