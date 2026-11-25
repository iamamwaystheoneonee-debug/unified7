import assert from 'node:assert/strict';
import { createAssetSyncQueue, type QueueClient, type QueuePool } from '../src/lib/asset-sync-queue';

async function main() {
  const calls: Array<{sql:string;values?:unknown[]}> = [];
  let releaseCount = 0;
  let nextRows: any[] = [];
  let rowCount: number | null = 1;
  const client: QueueClient = {
    async query(sql, values) { calls.push({sql,values}); return {rows:nextRows,rowCount}; },
    release() { releaseCount++; }
  };
  const pool: QueuePool = { async connect() { return client; } };
  const queue = createAssetSyncQueue(pool);

  await assert.rejects(() => queue.enqueue('', {dedupeKey:'d1',chains:[10]}), /AUTHENTICATED_USER_ID_REQUIRED/);
  await assert.rejects(() => queue.enqueue('u1', {dedupeKey:'d1',chains:[999]}), /CHAIN_SET_INVALID/);
  assert.equal(calls.length, 0);

  nextRows = [{id:'5',user_id:'u1',requested_chains:[10,8453],status:'PENDING',attempts:0,max_attempts:8,lease_owner:null,lease_expires_at:null,checkpoint:{}}];
  const job = await queue.enqueue('u1',{dedupeKey:'nightly-2026-11-25',chains:[10,8453,10]});
  assert.equal(job.id,'5');
  assert.deepEqual(job.chains,[10,8453]);
  nextRows = [{id:'5',user_id:'u1',requested_chains:[10,8453],status:'PENDING',attempts:0,max_attempts:8,lease_owner:null,lease_expires_at:null,checkpoint:{}}];
  const fetched = await queue.get('u1','5');
  assert.equal(fetched?.status,'PENDING');
  nextRows = [];
  assert.equal(await queue.get('other-user','5'), null, 'a different tenant cannot read the job');
  assert.ok(calls.some(c => c.sql.includes('WHERE id = $1 AND user_id = $2')), 'job reads must be tenant scoped');
  assert.ok(calls.some(c => c.sql.includes('ON CONFLICT (user_id, dedupe_key)') && c.sql.includes('requested_chains = EXCLUDED.requested_chains')));
  nextRows=[];
  await assert.rejects(() => queue.enqueue('u1',{dedupeKey:'nightly-2026-11-25',chains:[1]}), /IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD/);
  assert.deepEqual(calls.filter(c=>c.sql.includes('set_config')).map(c=>c.values?.[0]),['u1']);
  assert.equal(releaseCount,1);

  calls.length=0;
  nextRows=[{id:'5',user_id:'u1',requested_chains:[10],status:'RUNNING',attempts:1,max_attempts:8,lease_owner:'worker-a',lease_expires_at:'2026-11-25T10:00:00Z',checkpoint:{lastChain:1}}];
  const claimed=await queue.claim('u1','worker-a',60);
  assert.equal(claimed?.leaseOwner,'worker-a');
  assert.ok(calls.some(c=>c.sql.includes('LIMIT 1 FOR UPDATE SKIP LOCKED')), 'claim query must use PostgreSQL SELECT clause ordering');
  assert.ok(calls.some(c=>c.sql.includes("status = 'DEAD'") && c.sql.includes('attempts >= max_attempts')), 'claim must terminalize expired exhausted leases');
  await assert.rejects(()=>queue.claim('u1','worker-a',2),/LEASE_SECONDS_INVALID/);

  calls.length=0;
  nextRows=[{lease_expires_at:'2026-11-25T10:02:00Z'}];
  const renewed=await queue.renewLease('u1','5','worker-a',180);
  assert.equal(renewed,'2026-11-25T10:02:00Z');
  assert.ok(calls.some(c=>c.sql.includes('lease_expires_at > NOW()') && c.sql.includes('RETURNING lease_expires_at')));
  await assert.rejects(()=>queue.renewLease('u1','5','worker-b',2),/LEASE_SECONDS_INVALID/);

  calls.length=0;
  await queue.checkpoint('u1','5','worker-a',{lastCompletedChain:10});
  assert.ok(calls.some(c=>c.sql.includes('lease_expires_at > NOW()')));
  rowCount=0;
  await assert.rejects(()=>queue.complete('u1','5','worker-b'),/JOB_LEASE_NOT_OWNED/);

  rowCount=1; nextRows=[{status:'PENDING'}];
  const status=await queue.fail('u1','5','worker-a','RPC_TIMEOUT',120);
  assert.equal(status,'PENDING');
  assert.ok(calls.some(c=>c.sql.includes('lease_expires_at > NOW()')), 'expired lease owner cannot mutate a job');
  assert.ok(calls.some(c=>c.sql.includes("status = CASE WHEN attempts >= max_attempts THEN 'DEAD' ELSE 'PENDING' END")));

  assert.ok(calls.filter(c=>c.sql==='BEGIN').length>=1);
  rowCount=3;
  const reaped=await queue.reapExhaustedLeases('u1');
  assert.equal(reaped,3);
  assert.ok(calls.some(c=>c.sql.includes("status = 'DEAD'") && c.sql.includes('attempts >= max_attempts')));
  assert.ok(calls.filter(c=>c.sql.includes('ROLLBACK')).length>=1, 'failed ownership checks must roll back their transaction');
  console.log('PASS: durable queue validates jobs, scopes tenants, claims with leases, renews active leases, checkpoints, and retries safely.');
}
void main();
