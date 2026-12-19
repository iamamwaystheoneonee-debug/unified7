import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import {createWorkerStore} from './postgres-worker-store.mjs';

test('isolated PostgreSQL lease contention, recovery, scheduling and audit', async () => {
  const url = process.env.AVERY_TEST_DATABASE_URL;
  assert.ok(url && url !== process.env.AVERY_WORKER_DATABASE_URL && url !== process.env.DATABASE_URL,
    'Dedicated test database required');
  const options = {connectionString:url, max:4, connectionTimeoutMillis:5000, statement_timeout:10000};
  const id = 'test-' + [...randomBytes(24)].map(b => String.fromCharCode(97 + b%26)).join('');
  const pool = new pg.Pool(options);
  try {
    const store = await createWorkerStore(pool);
    const claim = () => store.claimDue(id,Date.now(),3600);
    const claims = await Promise.all(Array.from({length:12},claim));
    assert.equal(claims.filter(Boolean).length,1);
    const abandoned = claims.find(Boolean);
    await pool.query("UPDATE avery_role_leases SET lease_until=now()-interval '1 second' WHERE role_id=$1",[id]);
    const replacement = await claim();
    assert.ok(replacement);
    await assert.rejects(store.complete(abandoned,{}),/Lease expired or lost/);
    await assert.rejects(store.fail(abandoned),/Lease expired or lost/);
    await assert.rejects(store.complete(replacement,'a'.repeat(16385)),/Evidence too large/);
    await store.fail(replacement);
    assert.equal(await claim(),null);
    await pool.query("UPDATE avery_role_leases SET next_due=now()-interval '1 second' WHERE role_id=$1",[id]);
    const retry = await claim();
    assert.ok(retry);
    await store.complete(retry,{test:true});
    await assert.rejects(store.complete(retry,{}),/Lease expired or lost/);
  } finally { await pool.end(); }

  const reopened = new pg.Pool(options);
  try {
    const store = await createWorkerStore(reopened);
    assert.equal(await store.claimDue(id,Date.now(),3600),null);
    const lease = await reopened.query(`SELECT evidence, failures, token,
      next_due-last_success=interval '1 hour' AS scheduled FROM avery_role_leases WHERE role_id=$1`,[id]);
    assert.deepEqual(lease.rows,[{evidence:{test:true},failures:0,token:null,scheduled:true}]);
    const events = await reopened.query('SELECT event, failures FROM avery_role_events WHERE role_id=$1 ORDER BY id',[id]);
    assert.deepEqual(events.rows.map(row => [row.event,row.failures]),[
      ['claimed',0],['claimed',0],['failed',1],['claimed',1],['completed',0]
    ]);
  } finally { await reopened.end(); }
});
