import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {createWorkerStore} from './postgres-worker-store.mjs';
test('isolated PostgreSQL lease lifecycle',async()=>{
 const url=process.env.AVERY_TEST_DATABASE_URL;
 assert.ok(url,'Dedicated test database required');
 const pool=new pg.Pool({connectionString:url});
 try{
 const store=await createWorkerStore(pool);
 const id='test-'+Date.now().toString(36).replace(/[0-9]/g,'a');
 const lease=await store.claimDue(id,Date.now(),60);
 assert.ok(lease);
 assert.equal(await store.claimDue(id,Date.now(),60),null);
 await store.complete(lease,{test:true});
 assert.equal(await store.claimDue(id,Date.now(),60),null);
 await assert.rejects(store.complete(lease,{}),/Lease expired or lost/);
 }finally{await pool.end();}
});
