import { spawnSync } from 'node:child_process';
import { EncryptedStorage } from '../lib/encrypted-db.js';

let persistenceHealthy = true;

export function postgresPersistenceHealthy(): boolean {
  return persistenceHealthy;
}

function markPersistenceUnhealthy(): void {
  persistenceHealthy = false;
}

export function ledgerSql(sql: string): string {
  const result = spawnSync('psql', ['-XqAt', '-w', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
    encoding: 'utf8',
    timeout: 15_000,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c statement_timeout=10000' },
  });
  if (result.error || result.status !== 0) {
    persistenceHealthy = false;
    throw new Error('POSTGRES_LEDGER_QUERY_FAILED');
  }
  return result.stdout.trim();
}

export class PostgresLedger {
  private revision = '';
  private failed = false;
  private readonly key: string;

  constructor() {
    this.key = process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '';
    if (this.key.length < 32) throw new Error('POSTGRES_LEDGER_ENCRYPTION_KEY_REQUIRED');
  }

  read(): string {
    const row = ledgerSql("SELECT revision || ':' || ciphertext FROM unified7_ledger WHERE singleton;");
    const match = /^([1-9]\d*):([A-Za-z0-9+/=]+)$/.exec(row);
    if (!match) {
      markPersistenceUnhealthy();
      throw new Error('POSTGRES_LEDGER_RESTORE_REQUIRED');
    }
    const plaintext = EncryptedStorage.decrypt(match[2], this.key);
    if (plaintext === null) {
      markPersistenceUnhealthy();
      throw new Error('POSTGRES_LEDGER_DECRYPTION_FAILED');
    }
    this.revision = match[1];
    return plaintext;
  }

  write(plaintext: string): void {
    if (this.failed || !this.revision) throw new Error('POSTGRES_LEDGER_RESTART_REQUIRED');
    const ciphertext = EncryptedStorage.encrypt(plaintext, this.key);
    try {
      // Revision is read from PostgreSQL and validated as digits. Ciphertext is base64.
      const next = ledgerSql(`UPDATE unified7_ledger SET revision = revision + 1,
        ciphertext = '${ciphertext}', updated_at = now()
        WHERE singleton AND revision = ${this.revision} RETURNING revision;`);
      if (!/^[1-9]\d*$/.test(next)) throw new Error('POSTGRES_LEDGER_CONCURRENT_WRITER');
      this.revision = next;
    } catch (error) {
      // A lost acknowledgement may follow a successful commit. Fence further writes.
      this.failed = true;
      markPersistenceUnhealthy();
      throw error;
    }
  }
}

function sessionLiteral(sid: string): string {
  if (!/^sess_[a-f0-9-]{36}$/.test(sid)) throw new Error('INVALID_SESSION_ID');
  return `'${sid}'`;
}

export function postgresSessionRevoked(sid: string): boolean {
  return ledgerSql(`SELECT 1 FROM unified7_revoked_session WHERE sid = ${sessionLiteral(sid)};`) === '1';
}

export function revokePostgresSession(sid: string, expiresAtSeconds: number): boolean {
  if (!Number.isSafeInteger(expiresAtSeconds) || expiresAtSeconds <= 0) throw new Error('INVALID_SESSION_EXPIRY');
  return ledgerSql(`INSERT INTO unified7_revoked_session (sid,expires_at)
    VALUES (${sessionLiteral(sid)},to_timestamp(${expiresAtSeconds}))
    ON CONFLICT DO NOTHING RETURNING 1;`) === '1';
}
