import crypto from 'node:crypto';
import { Pool, type PoolClient } from 'pg';

export interface LedgerSnapshot<T> {
  revision: number;
  payload: T;
  sha256: string;
  updatedAt: string;
}

export interface LedgerStoreOptions {
  databaseUrl?: string;
  encryptionKey?: string;
  namespace?: string;
  ssl?: boolean;
}

/**
 * Durable, encrypted PostgreSQL snapshot store.
 *
 * This is deliberately an explicit adapter: it never silently creates a new
 * key, imports legacy JSON, or overwrites a newer revision. Callers must
 * perform a verified backup/import and explicitly opt into this store.
 */
export class PostgresLedgerStore<T extends object> {
  private readonly pool: Pool;
  private readonly key: string;
  private readonly namespace: string;

  constructor(options: LedgerStoreOptions = {}) {
    const databaseUrl = options.databaseUrl || process.env.DATABASE_URL;
    const encryptionKey = options.encryptionKey
      || process.env.SOVEREIGN_DB_ENCRYPTION_KEY
      || process.env.SOVEREIGN_ENCRYPTION_KEY;
    if (!databaseUrl) throw new Error('DATABASE_URL is required for PostgreSQL ledger storage.');
    if (!encryptionKey || encryptionKey.length < 32) {
      throw new Error('A configured ledger encryption key of at least 32 characters is required.');
    }
    this.key = encryptionKey;
    this.namespace = options.namespace || 'unified7-primary-ledger';
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: options.ssl ?? (process.env.PGSSLMODE === 'require' ? { rejectUnauthorized: true } : undefined),
      max: 5,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
      application_name: 'unified7-ledger'
    });
  }

  private encrypt(value: T): { envelope: string; sha256: string } {
    const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const derived = crypto.scryptSync(this.key, salt, 32);
    const cipher = crypto.createCipheriv('aes-256-gcm', derived, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    const envelope = JSON.stringify({
      version: 1,
      algorithm: 'aes-256-gcm',
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: ciphertext.toString('base64')
    });
    return { envelope, sha256: crypto.createHash('sha256').update(plaintext).digest('hex') };
  }

  private decrypt(envelopeText: string, expectedHash: string): T {
    if (!/^[a-f0-9]{64}$/i.test(expectedHash)) {
      throw new Error('Invalid ledger snapshot integrity hash format.');
    }
    const envelope = JSON.parse(envelopeText);
    if (envelope?.version !== 1 || envelope?.algorithm !== 'aes-256-gcm') {
      throw new Error('Unsupported ledger snapshot encryption envelope.');
    }
    const salt = Buffer.from(envelope.salt, 'base64');
    const iv = Buffer.from(envelope.iv, 'base64');
    const tag = Buffer.from(envelope.tag, 'base64');
    const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
    if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16) {
      throw new Error('Invalid ledger snapshot encryption envelope.');
    }
    const derived = crypto.scryptSync(this.key, salt, 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', derived, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const actualHash = crypto.createHash('sha256').update(plaintext).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(actualHash, 'hex'), Buffer.from(expectedHash, 'hex'))) {
      throw new Error('Ledger snapshot integrity hash mismatch.');
    }
    return JSON.parse(plaintext.toString('utf8')) as T;
  }

  async healthCheck(): Promise<{ ok: boolean; databaseTime: string }> {
    const result = await this.pool.query<{ now: Date }>('SELECT NOW() AS now');
    return { ok: true, databaseTime: result.rows[0].now.toISOString() };
  }

  async loadLatest(): Promise<LedgerSnapshot<T> | null> {
    const result = await this.pool.query<{
      revision: string; encrypted_payload: string; payload_sha256: string; updated_at: Date;
    }>(
      'SELECT revision, encrypted_payload, payload_sha256, updated_at FROM unified7_ledger_snapshots WHERE namespace = $1',
      [this.namespace]
    );
    if (!result.rowCount) return null;
    const row = result.rows[0];
    return {
      revision: Number(row.revision),
      payload: this.decrypt(row.encrypted_payload, row.payload_sha256),
      sha256: row.payload_sha256,
      updatedAt: row.updated_at.toISOString()
    };
  }

  /**
   * Compare-and-swap write. expectedRevision=0 creates a new ledger only;
   * subsequent writes must supply the exact revision they loaded.
   */
  async saveSnapshot(payload: T, expectedRevision: number): Promise<LedgerSnapshot<T>> {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      throw new Error('expectedRevision must be a non-negative safe integer.');
    }
    const { envelope, sha256 } = this.encrypt(payload);
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize even the first insert, where SELECT FOR UPDATE has no row to lock.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [this.namespace]);
      const current = await client.query<{ revision: string }>(
        'SELECT revision FROM unified7_ledger_snapshots WHERE namespace = $1 FOR UPDATE',
        [this.namespace]
      );
      const actualRevision = current.rowCount ? Number(current.rows[0].revision) : 0;
      if (actualRevision !== expectedRevision) {
        throw new Error(`Ledger revision conflict: expected ${expectedRevision}, found ${actualRevision}. Reload and reconcile before retrying.`);
      }
      const nextRevision = actualRevision + 1;
      await client.query(
        `INSERT INTO unified7_ledger_snapshots
          (namespace, revision, encrypted_payload, payload_sha256, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (namespace) DO UPDATE SET
          revision = EXCLUDED.revision,
          encrypted_payload = EXCLUDED.encrypted_payload,
          payload_sha256 = EXCLUDED.payload_sha256,
          updated_at = NOW()`,
        [this.namespace, nextRevision, envelope, sha256]
      );
      await client.query('COMMIT');
      return { revision: nextRevision, payload, sha256, updatedAt: new Date().toISOString() };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
