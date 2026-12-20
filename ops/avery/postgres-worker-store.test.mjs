import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkerStore} from './postgres-worker-store.mjs';
for(const [db,role] of [['neondb','avery_worker'],['avery_worker','postgres'],['neondb','postgres']]){
 test('rejects '+db+'/'+role+' before DDL',async()=>{
 const calls=[];const pool={query:async sql=>{calls.push(sql);return {rows:[{db,role}]};}};
 await assert.rejects(createWorkerStore(pool),/Dedicated Avery/);
 assert.equal(calls.length,1);
 });
}
test('allows dedicated identity',async()=>{
 const calls=[];const pool={query:async sql=>{calls.push(sql);return {rows:[{db:'avery_worker',role:'avery_worker'}]};}};
 const store=await createWorkerStore(pool);
 assert.equal(typeof store.claimDue,'function');assert.equal(calls.length,3);assert.match(calls[2],/avery_role_events/);assert.match(calls[1],/CREATE TABLE/);
});
