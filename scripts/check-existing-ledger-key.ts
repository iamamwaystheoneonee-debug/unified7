// Offline, read-only. Run under the target's existing secret configuration:
// node --import tsx scripts/check-existing-ledger-key.ts HISTORICAL_FILE APPROVED_PLAINTEXT_SHA256
// Use an independently preserved pre-recovery encrypted ledger and an independently
// trusted digest of its exact UTF-8 plaintext. A fresh staging copy cannot prove key continuity.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { EncryptedStorage } from '../src/lib/encrypted-db.js';

const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

function check(): string | null {
  const [, , filename, digest] = process.argv;
  if (process.argv.length !== 4 || !filename || !/^[a-f0-9]{64}$/i.test(digest)) {
    return 'HISTORICAL_FILE_AND_APPROVED_PLAINTEXT_DIGEST_REQUIRED';
  }
  const key = (process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '').trim();
  if (key.length < 32) return 'EXISTING_KEY_REQUIRED';
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  let ciphertext: string;
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || !stat.size || stat.size > 64 * 1024 * 1024) return 'INVALID_HISTORICAL_FILE';
    ciphertext = fs.readFileSync(fd, 'utf8').trim();
  } finally {
    fs.closeSync(fd);
  }
  if (ciphertext.startsWith('{')) {
    const archive = JSON.parse(ciphertext);
    if (archive.format !== 'unified7-encrypted-ledger-v1' || typeof archive.ciphertext !== 'string') {
      return 'ENCRYPTED_LEDGER_REQUIRED';
    }
    if (archive.sha256 !== sha256(archive.ciphertext)) return 'ARCHIVE_CHECKSUM_MISMATCH';
    ciphertext = archive.ciphertext;
  }
  const raw = Buffer.from(ciphertext, 'base64');
  if (raw.length <= 96 || raw.toString('base64') !== ciphertext) return 'INVALID_CIPHERTEXT_ENCODING';
  const plaintext = EncryptedStorage.decrypt(ciphertext, key);
  if (plaintext === null) return 'HISTORICAL_AUTHENTICATION_FAILED';
  if (sha256(plaintext) !== digest.toLowerCase()) return 'HISTORICAL_PLAINTEXT_DIGEST_MISMATCH';
  const ledger = JSON.parse(plaintext);
  if (!Array.isArray(ledger?.users) || !ledger.users.length ||
      !Array.isArray(ledger.wallets) || !ledger.wallets.length ||
      !Array.isArray(ledger.transactions)) return 'HISTORICAL_LEDGER_SHAPE_INVALID';
  return null;
}

try {
  const error = check();
  if (error) {
    console.error(error);
    process.exitCode = 1;
  } else {
    console.log('HISTORICAL_LEDGER_KEY_AND_PLAINTEXT_MATCH');
  }
} catch {
  console.error('HISTORICAL_LEDGER_READ_OR_PARSE_FAILED');
  process.exitCode = 1;
}
