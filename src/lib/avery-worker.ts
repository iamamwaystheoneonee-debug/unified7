import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

export type AveryJobKind = 'status' | 'summarize';
export type AveryLease = { jobId: string; leaseToken: string; kind: AveryJobKind; attempt: number };
const table = 'public.unified7_avery_job';
const uuid = (value: string) => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) {
    throw new Error('AVERY_INVALID_REFERENCE');
  }
  return value;
};

/**
 * Server only. Bind to the authenticated subject and an existing Trust Mesh
 * intent. 003 enforces grant and intent validity on each statement. This is an
 * at-least-once queue for informational work, never a financial dispatcher.
 * Resolve result references via a separate subject-authorized lookup.
 */
export class AveryWorkerQueue {
  constructor(private readonly pool: Pool, private readonly subject: string, private readonly intent: string) {
    if (typeof subject !== 'string' || !subject.trim() || subject.length > 128 || subject.includes('\0')) {
      throw new Error('AVERY_INVALID_SUBJECT');
    }
    uuid(intent);
  }

  private async run<T>(work: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    let destroy = false;
    try {
      await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await db.query("SET LOCAL statement_timeout='8s'");
      await db.query("SELECT set_config('unified7.avery_tenant',$1,true)", [this.subject]);
      const guard = await db.query("SELECT row_security_active('public.unified7_avery_job') AS enforced");
      if (guard.rows[0]?.enforced !== true) throw new Error('AVERY_RLS_REQUIRED');
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      try { await db.query('ROLLBACK'); } catch { destroy = true; }
      // Never pass PostgreSQL diagnostics, job payloads or query arguments to clients.
      if (error instanceof Error && /^AVERY_[A-Z_]+$/.test(error.message)) throw error;
      throw new Error('AVERY_JOB_DENIED_OR_UNAVAILABLE');
    } finally {
      db.release(destroy);
    }
  }

  async enqueue(requestId: string, kind: AveryJobKind): Promise<string> {
    if (kind !== 'status' && kind !== 'summarize') throw new Error('AVERY_INVALID_KIND');
    uuid(requestId);
    return this.run(async db => {
      const args = [this.subject, this.intent, requestId, kind];
      await db.query(`INSERT INTO ${table} (tenant_id,intent_nonce,request_id,kind,job_id)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id,request_id) DO NOTHING`, [...args, randomUUID()]);
      const result = await db.query(`SELECT job_id FROM ${table}
        WHERE tenant_id=$1 AND intent_nonce=$2 AND request_id=$3 AND kind=$4`, args);
      if (!result.rows[0]) throw new Error('AVERY_REQUEST_UNAVAILABLE');
      return result.rows[0].job_id;
    });
  }

  async claim(): Promise<AveryLease | null> {
    return this.run(async db => {
      const args = [this.subject, this.intent];
      await db.query(`UPDATE ${table} SET state='dead',lease_token=NULL,lease_until=NULL,updated_at=now()
        WHERE tenant_id=$1 AND intent_nonce=$2 AND state='leased' AND attempts>=5 AND lease_until<=clock_timestamp()`, args);
      const { rows } = await db.query(`WITH ready AS (
        SELECT tenant_id,job_id FROM ${table}
        WHERE tenant_id=$1 AND intent_nonce=$2 AND attempts<5 AND
          ((state='queued' AND eligible_at<=clock_timestamp()) OR (state='leased' AND lease_until<=clock_timestamp()))
        ORDER BY eligible_at,created_at,job_id LIMIT 1 FOR UPDATE SKIP LOCKED
      ) UPDATE ${table} j SET state='leased',lease_token=$3,lease_until=clock_timestamp()+interval '30 seconds',
        attempts=attempts+1,updated_at=clock_timestamp()
        FROM ready WHERE j.tenant_id=ready.tenant_id AND j.job_id=ready.job_id
        RETURNING j.job_id AS "jobId", j.lease_token AS "leaseToken", j.kind, j.attempts AS attempt`,
        [...args, randomUUID()]);
      return rows[0] ?? null;
    });
  }

  private async transition(lease: AveryLease, update: string, resultRef?: string): Promise<boolean> {
    const args = [this.subject, this.intent, uuid(lease.jobId), uuid(lease.leaseToken)];
    if (resultRef !== undefined) args.push(uuid(resultRef));
    return this.run(async db => {
      const result = await db.query(`UPDATE ${table} SET ${update},updated_at=clock_timestamp()
        WHERE tenant_id=$1 AND intent_nonce=$2 AND job_id=$3 AND lease_token=$4
          AND state='leased' AND lease_until>clock_timestamp()`, args);
      return result.rowCount === 1;
    });
  }

  heartbeat(lease: AveryLease) {
    return this.transition(lease, "lease_until=clock_timestamp()+interval '30 seconds'");
  }
  complete(lease: AveryLease, resultRef: string) {
    return this.transition(lease, "state='completed',result_ref=$5,lease_token=NULL,lease_until=NULL", uuid(resultRef));
  }
  retry(lease: AveryLease) {
    return this.transition(lease, `state=CASE WHEN attempts>=5 THEN 'dead' ELSE 'queued' END,
      eligible_at=clock_timestamp()+make_interval(secs=>power(2,attempts::int)),
      lease_token=NULL,lease_until=NULL`);
  }
  async status(jobId: string): Promise<{ state: string; attempts: number; resultRef: string | null } | null> {
    return this.run(async db => {
      const result = await db.query(`SELECT state,attempts,result_ref AS "resultRef" FROM ${table}
        WHERE tenant_id=$1 AND intent_nonce=$2 AND job_id=$3`, [this.subject, this.intent, uuid(jobId)]);
      return result.rows[0] ?? null;
    });
  }
}
