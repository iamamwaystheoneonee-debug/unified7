// Synthetic only. Run on a fresh disposable CircleCI PostgreSQL service.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { AveryWorkerQueue } from '../src/lib/avery-worker.js';

const database = 'unified7_portable_test_avery';
assert.equal(process.env.PGHOST, '127.0.0.1');
assert.equal(process.env.PGDATABASE, database);
assert.equal(process.env.PGPASSWORD, 'portable-test-only');
const config = { host: '127.0.0.1', port: 5432, database, user: 'postgres', password: 'portable-test-only', ssl: false };
const admin = new Pool(config);
const role = 'avery_fixture_' + randomUUID().replaceAll('-', '');
const pool = new Pool({ ...config, options: '-c role=' + role });
const raw = (filename: string) => readFileSync(new URL('../ops/portable/sql/' + filename, import.meta.url), 'utf8');
const intent = randomUUID();
const subject = 'synthetic-test-subject';
const queue = new AveryWorkerQueue(pool,subject,intent);
const stranger = new AveryWorkerQueue(pool,'other-test-subject',intent);
const table = 'public.unified7_avery_job';
try {
  assert.equal((await admin.query("SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace")).rows[0].count,'0');
  await admin.query(raw('002-trust-mesh.sql'));
  await admin.query(raw('003-avery-worker.sql'));
  await admin.query(`CREATE ROLE ${role} NOSUPERUSER NOBYPASSRLS NOLOGIN;
    GRANT USAGE ON SCHEMA public TO ${role};
    GRANT SELECT ON unified7_trust_grant,unified7_transaction_intent TO ${role};
    GRANT SELECT,INSERT,UPDATE ON ${table} TO ${role}`);
  const req = randomUUID();
  await assert.rejects(new AveryWorkerQueue(admin,subject,intent).claim(),/AVERY_RLS_REQUIRED/);
  await assert.rejects(queue.enqueue(req,'status'));
  await admin.query(`INSERT INTO unified7_trust_grant
    (id,subject_id,provider,provider_connection_id,capabilities,state,expires_at)
    VALUES ('fixture',$1,'test','test-account','["receive"]','ACTIVE',now()+interval '1 hour')`, [subject]);
  await admin.query(`INSERT INTO unified7_transaction_intent
    (nonce,idempotency_key,intent_hash,grant_id,provider_connection_id,subject_id,provider,operation,state,authorized_at,expires_at)
    VALUES ($1,$2,repeat('a',64),'fixture','test-account',$3,'test','receive','AUTHORIZED',now(),now()+interval '1 hour')`,
    [intent,randomUUID(),subject]);
  await assert.rejects(stranger.enqueue(req,'status'));
  await assert.rejects(queue.enqueue(req,'send' as any),/AVERY_INVALID_KIND/);
  const [job,replay] = await Promise.all([queue.enqueue(req,'status'),queue.enqueue(req,'status')]);
  assert.equal(job,replay);
  await assert.rejects(queue.enqueue(req,'summarize'),/AVERY_REQUEST_UNAVAILABLE/);
  assert.equal(await stranger.status(job),null);
  assert.equal(await stranger.claim(),null);
  const claims = (await Promise.all([queue.claim(),queue.claim()])).filter(Boolean);
  assert.equal(claims.length,1);
  const first = claims[0]!;
  assert.equal(await stranger.heartbeat(first),false);
  assert.equal(await queue.heartbeat(first),true);
  await admin.query(`UPDATE ${table} SET lease_until=now()-interval '1 second' WHERE job_id=$1`, [job]);
  assert.equal(await queue.complete(first,randomUUID()),false);
  const next = (await queue.claim())!;
  assert.equal(next.attempt,2);
  assert.equal(await queue.retry(first),false);
  const resultRef = randomUUID();
  assert.equal(await queue.complete(next,resultRef),true);
  assert.equal(await queue.complete(next,resultRef),false);
  assert.equal((await queue.status(job))?.resultRef,resultRef);
  const retryId = await queue.enqueue(randomUUID(),'summarize');
  for (let n=1;n<=5;n++) {
    const lease = (await queue.claim())!;
    assert.equal(lease.attempt,n);
    assert.equal(await queue.retry(lease),true);
    assert.equal(await queue.claim(),null);
    await admin.query(`UPDATE ${table} SET eligible_at=now() WHERE job_id=$1`,[retryId]);
  }
  assert.equal((await queue.status(retryId))?.state,'dead');
  await queue.enqueue(randomUUID(),'status');
  const revoked = (await queue.claim())!;
  await admin.query("UPDATE unified7_trust_grant SET state='REVOKED',revoked_at=now() WHERE id='fixture'");
  assert.equal(await queue.heartbeat(revoked),false);
  assert.equal(await queue.complete(revoked,randomUUID()),false);
  assert.equal(await queue.status(job),null);
  await assert.rejects(queue.enqueue(randomUUID(),'status'));
  assert.equal((await admin.query("SELECT state FROM unified7_transaction_intent")).rows[0].state,'AUTHORIZED');
  console.log('Avery queue isolation, idempotency, expiry, fencing, dead letters and Trust Mesh revocation passed');
} finally {
  await pool.end();
  await admin.end();
}
