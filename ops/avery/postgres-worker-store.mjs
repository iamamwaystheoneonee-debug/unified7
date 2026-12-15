import { randomUUID } from 'node:crypto';

export async function createWorkerStore(pool) {
  const identity = await pool.query('SELECT current_database() AS db, current_user AS role');
  if (identity.rows[0]?.db !== 'avery_worker' || identity.rows[0]?.role !== 'avery_worker') throw new Error('Dedicated Avery database and role required');
  await pool.query(`CREATE TABLE IF NOT EXISTS avery_role_leases (
    role_id text PRIMARY KEY, token uuid, lease_until timestamptz,
    next_due timestamptz NOT NULL DEFAULT now(),
    last_success timestamptz, last_failure timestamptz,
    evidence jsonb, failures integer NOT NULL DEFAULT 0
  )`);
  return {
    async claimDue(roleId, now, intervalSeconds) {
      if (!/^[a-z-]{1,64}$/.test(roleId) || !Number.isInteger(intervalSeconds) || intervalSeconds < 60) throw new Error('Invalid role schedule');
      const token = randomUUID();
      const result = await pool.query(`INSERT INTO avery_role_leases(role_id,token,lease_until)
        VALUES ($1,$2,now()+interval '5 minutes')
        ON CONFLICT(role_id) DO UPDATE SET token=$2,lease_until=now()+interval '5 minutes'
        WHERE avery_role_leases.next_due<=now() AND
        (avery_role_leases.lease_until IS NULL OR avery_role_leases.lease_until<=now())
        RETURNING role_id`, [roleId,token]);
      return result.rowCount ? {roleId,token,intervalSeconds} : null;
    },
    async complete(lease,evidence) {
      const encoded = JSON.stringify(evidence ?? null);
      if (Buffer.byteLength(encoded)>16384) throw new Error('Evidence too large');
      const result = await pool.query(`UPDATE avery_role_leases SET token=NULL,lease_until=NULL,
        next_due=now()+$3*interval '1 second',last_success=now(),evidence=$4::jsonb,failures=0
        WHERE role_id=$1 AND token=$2 AND lease_until>now()`,
        [lease.roleId,lease.token,lease.intervalSeconds,encoded]);
      if(result.rowCount!==1) throw new Error('Lease expired or lost');
    },
    async fail(lease) {
      await pool.query(`UPDATE avery_role_leases SET token=NULL,lease_until=NULL,
        next_due=now()+interval '60 seconds',last_failure=now(),failures=failures+1
        WHERE role_id=$1 AND token=$2 AND lease_until>now()`,[lease.roleId,lease.token]);
    }
  };
}
