import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { EncryptedStorage } from '../../src/lib/encrypted-db.js';
import { ledgerSql } from '../../src/db/postgres-ledger.js';

const stateKeys = ['users', 'wallets', 'transactions', 'auditLogs', 'yieldDestinations'];
const hash = (data: string) => createHash('sha256').update(data).digest('hex');
const [command, filename] = process.argv.slice(2);

try {
  const key = process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '';
  if (key.length < 32) throw new Error('LEDGER_ENCRYPTION_KEY_REQUIRED');
  const check = (ciphertext: string) => {
    if (!/^[A-Za-z0-9+/=]+$/.test(ciphertext)) throw new Error('INVALID_CIPHERTEXT');
    const data = JSON.parse(EncryptedStorage.decrypt(ciphertext, key) ?? 'null');
    if (stateKeys.some(name => !Array.isArray(data?.[name]))) throw new Error('INVALID_LEDGER_STATE');
    return Object.fromEntries(stateKeys.map(name => [name, data[name].length]));
  };
  const initialize = (ciphertext: string) => {
    const counts = check(ciphertext);
    if (ledgerSql(`INSERT INTO unified7_ledger (revision,ciphertext) VALUES (1,'${ciphertext}')
        ON CONFLICT DO NOTHING RETURNING revision;`) !== '1') throw new Error('LEDGER_ALREADY_EXISTS');
    console.log(JSON.stringify({ counts, sha256: hash(ciphertext) }));
  };

  switch (command) {
    case 'init-synthetic': {
      if (process.env.PORTABLE_SYNTHETIC_INIT !== 'yes') throw new Error('SYNTHETIC_INITIALIZATION_DISABLED');
      const state = Object.fromEntries(stateKeys.map(name => [name, []]));
      initialize(EncryptedStorage.encrypt(JSON.stringify(state), key));
      break;
    }
    case 'backup': {
      if (!filename) throw new Error('OUTPUT_FILE_REQUIRED');
      const ciphertext = ledgerSql('SELECT ciphertext FROM unified7_ledger WHERE singleton;');
      const counts = check(ciphertext);
      const sha256 = hash(ciphertext);
      writeFileSync(filename, JSON.stringify({ format: 'unified7-encrypted-ledger-v1', sha256, ciphertext }), {
        flag: 'wx', mode: 0o600,
      });
      console.log(JSON.stringify({ sha256, counts }));
      break;
    }
    case 'verify':
    case 'restore': {
      if (!filename) throw new Error('INPUT_FILE_REQUIRED');
      const { format, sha256, ciphertext } = JSON.parse(readFileSync(filename, 'utf8'));
      if (format !== 'unified7-encrypted-ledger-v1' || typeof ciphertext !== 'string' ||
          typeof sha256 !== 'string' || hash(ciphertext) !== sha256) throw new Error('ARCHIVE_CHECKSUM_MISMATCH');
      if (command === 'restore') initialize(ciphertext);
      else console.log(JSON.stringify({ sha256, counts: check(ciphertext) }));
      break;
    }
    default: throw new Error('COMMAND_REQUIRED');
  }
} catch (error) {
  // Do not echo database errors, archives, or secrets.
  const code = error instanceof Error && /^[A-Z_]+$/.test(error.message) ? error.message : 'LEDGER_TOOL_FAILED';
  console.error(code);
  process.exitCode = 1;
}
