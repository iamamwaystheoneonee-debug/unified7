import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { EncryptedStorage } from '../../src/lib/encrypted-db.js';
import { ledgerSql, postgresPsqlEnvironment } from '../../src/db/postgres-ledger.js';
import { verifyExistingAccount } from '../verify-existing-account.cjs.js';

const stateKeys = ['users', 'wallets', 'transactions', 'auditLogs', 'yieldDestinations'];
const hash = (data: string) => createHash('sha256').update(data).digest('hex');
const [command, filename, approval] = process.argv.slice(2);

try {
  const configuredKey = process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '';
  // Match runtime key normalization for production account verification and recovery.
  const accountRecovery = ['verify-account', 'plan-account-restore', 'restore-account'].includes(command);
  const key = accountRecovery ? configuredKey.trim() : configuredKey;
  if (key.length < 32) throw new Error('LEDGER_ENCRYPTION_KEY_REQUIRED');
  const check = (ciphertext: string, requireAccount = false) => {
    if (!/^[A-Za-z0-9+/=]+$/.test(ciphertext)) throw new Error('INVALID_CIPHERTEXT');
    const plaintext = EncryptedStorage.decrypt(ciphertext, key);
    const data = JSON.parse(plaintext ?? 'null');
    if (stateKeys.some(name => !Array.isArray(data?.[name]))) throw new Error('INVALID_LEDGER_STATE');
    if (requireAccount) verifyExistingAccount(process.env, () => plaintext);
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
    case 'verify-account':
    case 'plan-account-restore':
    case 'restore-account':
    case 'restore': {
      if (!filename) throw new Error('INPUT_FILE_REQUIRED');
      const { format, sha256, ciphertext } = JSON.parse(readFileSync(filename, 'utf8'));
      if (format !== 'unified7-encrypted-ledger-v1' || typeof ciphertext !== 'string' ||
          typeof sha256 !== 'string' || hash(ciphertext) !== sha256) throw new Error('ARCHIVE_CHECKSUM_MISMATCH');
      if (command === 'restore') initialize(ciphertext);
      else if (command === 'verify-account') {
        // An independently reconciled digest is mandatory; this command never
        // connects to PostgreSQL or writes archive, account, or ledger data.
        if (!approval || !/^[a-f0-9]{64}$/.test(approval) || approval !== sha256) {
          throw new Error('APPROVED_ARCHIVE_DIGEST_REQUIRED');
        }
        const counts = check(ciphertext, true);
        console.log(JSON.stringify({ sha256, counts, accountBinding: 'PASS' }));
      } else if (accountRecovery) {
        // The approval file is private, prepared from independently reconciled records,
        // not generated from the candidate. It is an operator attestation, not proof
        // of holdings, signing authority, or completeness.
        if (!approval) throw new Error('RECOVERY_APPROVAL_REQUIRED');
        const manifest = JSON.parse(readFileSync(approval, 'utf8'));
        if (manifest?.format !== 'unified7-approved-recovery-v1' ||
            manifest.originalSourceReconciled !== true || manifest.sha256 !== sha256 ||
            process.env.PAYOUT_QUEUE_WORKER_ENABLED !== 'false') {
          throw new Error('RECOVERY_APPROVAL_REQUIRED');
        }
        const counts = check(ciphertext, true);
        if (stateKeys.some(name => !Number.isSafeInteger(manifest.counts?.[name]) ||
            manifest.counts[name] !== counts[name])) throw new Error('APPROVED_RECORD_COUNTS_MISMATCH');
        const target = manifest.target;
        const connection = postgresPsqlEnvironment(process.env.DATABASE_URL!, process.env);
        if (!target || typeof target.host !== 'string' || typeof target.port !== 'string' ||
            typeof target.database !== 'string' || typeof target.role !== 'string' ||
            !target.host || !target.database || !target.role ||
            target.host !== connection.PGHOST || target.port !== connection.PGPORT ||
            target.database !== connection.PGDATABASE || target.role !== connection.PGUSER ||
            connection.PGHOSTADDR || connection.PGSERVICE || /-pooler(?:\.|$)/i.test(target.host) ||
            target.host.includes(',')) throw new Error('RECOVERY_TARGET_MISMATCH');
        const loopback = ['localhost', '127.0.0.1', '::1'].includes(target.host);
        if (!loopback && connection.PGSSLMODE !== 'verify-full') throw new Error('RECOVERY_TLS_VERIFICATION_REQUIRED');
        const identity = JSON.parse(ledgerSql(`SELECT json_build_object(
          'database', current_database(), 'role', current_user,
          'publicLedger', to_regclass('unified7_ledger') = to_regclass('public.unified7_ledger'),
          'canInsert', has_table_privilege(current_user, 'public.unified7_ledger', 'INSERT'))::text;`));
        if (identity.database !== target.database || identity.role !== target.role ||
            identity.publicLedger !== true || identity.canInsert !== true) {
          throw new Error('RECOVERY_TARGET_MISMATCH');
        }
        const read = () => ledgerSql("SELECT revision || ':' || ciphertext FROM public.unified7_ledger WHERE singleton;");
        const matches = (row: string) => {
          const match = /^([1-9]\d*):([A-Za-z0-9+/=]+)$/.exec(row);
          if (!match || hash(match[2]) !== sha256) throw new Error('LEDGER_ALREADY_EXISTS_OR_READBACK_MISMATCH');
          check(match[2], true);
          return match[1];
        };
        const before = read();
        if (before) {
          const revision = matches(before);
          console.log(JSON.stringify({ sha256, counts, accountBinding: 'PASS', status: 'ALREADY_MATCHED', revision }));
        } else if (command === 'plan-account-restore') {
          console.log(JSON.stringify({ sha256, counts, accountBinding: 'PASS', status: 'READY_EMPTY' }));
        } else {
          // The singleton primary key makes concurrent restores non-overwriting.
          // Never retry an ambiguous write blindly; rerunning first reads the row.
          const inserted = ledgerSql(`INSERT INTO public.unified7_ledger (revision,ciphertext)
            VALUES (1,'${ciphertext}') ON CONFLICT DO NOTHING RETURNING revision;`);
          const revision = matches(read());
          console.log(JSON.stringify({ sha256, counts, accountBinding: 'PASS',
            status: inserted === '1' ? 'RESTORED' : 'ALREADY_MATCHED', revision }));
        }
      } else console.log(JSON.stringify({ sha256, counts: check(ciphertext) }));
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
