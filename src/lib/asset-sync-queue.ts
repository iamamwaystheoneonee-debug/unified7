/**
 * Durable per-user PostgreSQL queue for read-only asset scans.
 * All operations require a session-derived user ID; never accept a body userId.
 * Jobs carry chain IDs only, never credentials, wallet keys, or transactions.
 */
export interface QueueQueryResult<T = Record<string, unknown>> {
  rows?: T[];
  rowCount: number | null;
}
export interface QueueClient {
  query<T = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<QueueQueryResult<T>>;
  release(): void;
}
export interface QueuePool { connect(): Promise<QueueClient>; }

export type AssetSyncJobStatus = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'DEAD';
export interface AssetSyncJob {
  id: string;
  userId: string;
  chains: number[];
  status: AssetSyncJobStatus;
  attempts: number;
  maxAttempts: number;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  checkpoint: Record<string, unknown>;
}
export interface EnqueueInput {
  dedupeKey: string;
  chains: number[];
  maxAttempts?: number;
}
const ALLOWED_CHAINS = new Set([1, 10, 42161, 8453]);

function identity(value: string): string {
  const v = String(value || '').trim();
  if (!v || v.length > 128) throw new Error('AUTHENTICATED_USER_ID_REQUIRED');
  return v;
}
function worker(value: string): string {
  const v = String(value || '').trim();
  if (!v || v.length > 128) throw new Error('WORKER_ID_REQUIRED');
  return v;
}
function mapJob(row: Record<string, unknown>): AssetSyncJob {
  return {
    id: String(row.id), userId: String(row.user_id), chains: row.requested_chains as number[],
    status: row.status as AssetSyncJobStatus, attempts: Number(row.attempts),
    maxAttempts: Number(row.max_attempts), leaseOwner: row.lease_owner ? String(row.lease_owner) : null,
    leaseExpiresAt: row.lease_expires_at ? String(row.lease_expires_at) : null,
    checkpoint: (row.checkpoint || {}) as Record<string, unknown>
  };
}
async function inTenant<T>(pool: QueuePool, userIdInput: string, work: (client: QueueClient) => Promise<T>): Promise<T> {
  const userId = identity(userIdInput);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* retain original error */ }
    throw error;
  } finally {
    client.release();
  }
}

export function createAssetSyncQueue(pool: QueuePool) {
  return {
    get(userIdInput: string, jobIdInput: string): Promise<AssetSyncJob | null> {
      const jobId = String(jobIdInput || '').trim();
      if (!/^\\d{1,20}$/.test(jobId)) throw new Error('JOB_ID_INVALID');
      return inTenant(pool, userIdInput, async client => {
        const result = await client.query(
          `SELECT id, user_id, requested_chains, status, attempts, max_attempts,
                  lease_owner, lease_expires_at, checkpoint
           FROM asset_sync_jobs WHERE id = $1 AND user_id = $2 LIMIT 1`,
          [jobId, identity(userIdInput)]
        );
        return result.rows?.[0] ? mapJob(result.rows[0]) : null;
      });
    },

    enqueue(userIdInput: string, input: EnqueueInput): Promise<AssetSyncJob> {
      const dedupeKey = String(input.dedupeKey || '').trim();
      const chains = [...new Set(input.chains || [])];
      const maxAttempts = input.maxAttempts ?? 8;
      if (!dedupeKey || dedupeKey.length > 160) throw new Error('DEDUPE_KEY_INVALID');
      if (!chains.length || chains.some(c => !ALLOWED_CHAINS.has(c))) throw new Error('CHAIN_SET_INVALID');
      if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 20) throw new Error('MAX_ATTEMPTS_INVALID');
      return inTenant(pool, userIdInput, async client => {
        const result = await client.query(
          `INSERT INTO asset_sync_jobs (user_id, job_type, dedupe_key, requested_chains, max_attempts)
           VALUES ($1, 'ASSET_SCAN', $2, $3, $4)
           ON CONFLICT (user_id, dedupe_key) DO UPDATE SET dedupe_key = EXCLUDED.dedupe_key
           WHERE asset_sync_jobs.requested_chains = EXCLUDED.requested_chains
           RETURNING id, user_id, requested_chains, status, attempts, max_attempts,
                     lease_owner, lease_expires_at, checkpoint`,
          [identity(userIdInput), dedupeKey, chains, maxAttempts]
        );
        if (!result.rows?.[0]) throw new Error('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD');
        return mapJob(result.rows[0]);
      });
    },

    claim(userIdInput: string, workerIdInput: string, leaseSeconds = 120): Promise<AssetSyncJob | null> {
      const workerId = worker(workerIdInput);
      if (!Number.isInteger(leaseSeconds) || leaseSeconds < 15 || leaseSeconds > 900) throw new Error('LEASE_SECONDS_INVALID');
      return inTenant(pool, userIdInput, async client => {
        // Expired jobs that exhausted their retry budget must be terminalized
        // before selecting a claimable job; otherwise they remain RUNNING forever.
        await client.query(
          `UPDATE asset_sync_jobs SET status = 'DEAD', lease_owner = NULL,
             lease_expires_at = NULL, last_error_code = 'LEASE_EXPIRED_MAX_ATTEMPTS',
             updated_at = NOW()
           WHERE user_id = $1 AND status = 'RUNNING'
             AND lease_expires_at < NOW() AND attempts >= max_attempts`,
          [identity(userIdInput)]
        );
        const result = await client.query(
          `WITH candidate AS (
             SELECT id FROM asset_sync_jobs
             WHERE user_id = $1 AND attempts < max_attempts
               AND ((status = 'PENDING' AND available_at <= NOW())
                 OR (status = 'RUNNING' AND lease_expires_at < NOW()))
             ORDER BY available_at, created_at
             FOR UPDATE SKIP LOCKED LIMIT 1
           )
           UPDATE asset_sync_jobs j
           SET status = 'RUNNING', lease_owner = $2,
               lease_expires_at = NOW() + ($3 * INTERVAL '1 second'),
               attempts = j.attempts + 1, updated_at = NOW()
           FROM candidate c WHERE j.id = c.id
           RETURNING j.id, j.user_id, j.requested_chains, j.status, j.attempts,
                     j.max_attempts, j.lease_owner, j.lease_expires_at, j.checkpoint`,
          [identity(userIdInput), workerId, leaseSeconds]
        );
        return result.rows?.[0] ? mapJob(result.rows[0]) : null;
      });
    },

    renewLease(userIdInput: string, jobId: string, workerIdInput: string, leaseSeconds = 120): Promise<string> {
      const workerId = worker(workerIdInput);
      if (!Number.isInteger(leaseSeconds) || leaseSeconds < 15 || leaseSeconds > 900) {
        throw new Error('LEASE_SECONDS_INVALID');
      }
      return inTenant(pool, userIdInput, async client => {
        const result = await client.query<{ lease_expires_at: string }>(
          `UPDATE asset_sync_jobs SET
             lease_expires_at = NOW() + ($4 * INTERVAL '1 second'), updated_at = NOW()
           WHERE id = $1 AND user_id = $2 AND status = 'RUNNING' AND lease_owner = $3
             AND lease_expires_at > NOW()
           RETURNING lease_expires_at`,
          [jobId, identity(userIdInput), workerId, leaseSeconds]
        );
        const expiresAt = result.rows?.[0]?.lease_expires_at;
        if (!expiresAt) throw new Error('JOB_LEASE_NOT_OWNED');
        return String(expiresAt);
      });
    },

    checkpoint(userIdInput: string, jobId: string, workerIdInput: string,
      checkpoint: Record<string, unknown>): Promise<void> {
      const workerId = worker(workerIdInput);
      const encoded = JSON.stringify(checkpoint);
      if (!encoded || encoded.length > 8192) throw new Error('CHECKPOINT_INVALID');
      return inTenant(pool, userIdInput, async client => {
        const result = await client.query(
          `UPDATE asset_sync_jobs SET checkpoint = $4::jsonb, updated_at = NOW()
           WHERE id = $1 AND user_id = $2 AND status = 'RUNNING' AND lease_owner = $3
             AND lease_expires_at > NOW()`,
          [jobId, identity(userIdInput), workerId, encoded]
        );
        if (result.rowCount !== 1) throw new Error('JOB_LEASE_NOT_OWNED');
      });
    },

    complete(userIdInput: string, jobId: string, workerIdInput: string): Promise<void> {
      const workerId = worker(workerIdInput);
      return inTenant(pool, userIdInput, async client => {
        const result = await client.query(
          `UPDATE asset_sync_jobs SET status = 'SUCCEEDED', lease_owner = NULL,
             lease_expires_at = NULL, completed_at = NOW(), updated_at = NOW()
           WHERE id = $1 AND user_id = $2 AND status = 'RUNNING' AND lease_owner = $3
             AND lease_expires_at > NOW()`,
          [jobId, identity(userIdInput), workerId]
        );
        if (result.rowCount !== 1) throw new Error('JOB_LEASE_NOT_OWNED');
      });
    },

    reapExhaustedLeases(userIdInput: string): Promise<number> {
      return inTenant(pool, userIdInput, async client => {
        const result = await client.query(
          `UPDATE asset_sync_jobs SET status = 'DEAD', lease_owner = NULL,
             lease_expires_at = NULL, last_error_code = 'LEASE_EXPIRED_MAX_ATTEMPTS',
             updated_at = NOW()
           WHERE user_id = $1 AND status = 'RUNNING'
             AND lease_expires_at < NOW() AND attempts >= max_attempts`,
          [identity(userIdInput)]
        );
        return result.rowCount ?? 0;
      });
    },

    fail(userIdInput: string, jobId: string, workerIdInput: string,
      errorCode: string, retryDelaySeconds: number): Promise<AssetSyncJobStatus> {
      const workerId = worker(workerIdInput);
      const safeCode = /^[A-Z0-9_]{1,80}$/.test(errorCode) ? errorCode : 'UNCLASSIFIED';
      if (!Number.isInteger(retryDelaySeconds) || retryDelaySeconds < 0 || retryDelaySeconds > 86400) {
        throw new Error('RETRY_DELAY_INVALID');
      }
      return inTenant(pool, userIdInput, async client => {
        const result = await client.query<{ status: AssetSyncJobStatus }>(
          `UPDATE asset_sync_jobs SET
             status = CASE WHEN attempts >= max_attempts THEN 'DEAD' ELSE 'PENDING' END,
             available_at = NOW() + ($4 * INTERVAL '1 second'),
             lease_owner = NULL, lease_expires_at = NULL,
             last_error_code = $3, updated_at = NOW()
           WHERE id = $1 AND user_id = $2 AND status = 'RUNNING' AND lease_owner = $5
             AND lease_expires_at > NOW()
           RETURNING status`,
          [jobId, identity(userIdInput), safeCode, retryDelaySeconds, workerId]
        );
        const status = result.rows?.[0]?.status;
        if (!status) throw new Error('JOB_LEASE_NOT_OWNED');
        return status;
      });
    }
  };
}
