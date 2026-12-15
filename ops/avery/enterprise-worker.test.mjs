import test from 'node:test';
import assert from 'node:assert/strict';
import {runDueAgents} from './enterprise-worker.mjs';

test('only eligible roles with handlers and leases execute',async()=>{
 const calls=[];
 const registry={roles:[
 {id:'allowed',mode:'observe-and-propose',intervalSeconds:3600},
 {id:'denied',mode:'execute',intervalSeconds:3600},
 {id:'missing',mode:'observe-and-propose',intervalSeconds:3600},
 {id:'busy',mode:'observe-and-propose',intervalSeconds:3600}]};
 const store={claimDue:async(id)=>{calls.push('claim:'+id);return id==='busy'?null:{id};},complete:async(l,e)=>calls.push(['complete',l.id,e]),fail:async()=>assert.fail('unexpected failure')};
 const handlers={allowed:async()=>({observed:true}),denied:async()=>assert.fail('denied'),busy:async()=>assert.fail('busy')};
 assert.deepEqual(await runDueAgents({registry,store,handlers,concurrency:1}),[{id:'allowed',status:'completed'}]);
 assert.deepEqual(calls,['claim:allowed',['complete','allowed',{observed:true}],'claim:busy']);
});
test('handler failure is recorded and later roles continue',async()=>{
 const registry={roles:['first','second'].map(id=>({id,mode:'observe-and-propose',intervalSeconds:3600}))};
 const calls=[];
 const store={claimDue:async(id)=>({id}),complete:async(l)=>calls.push('complete:'+l.id),fail:async(l)=>calls.push('fail:'+l.id)};
 const handlers={first:async()=>{throw new Error('failure');},second:async()=>({observed:true})};
 assert.deepEqual(await runDueAgents({registry,store,handlers,concurrency:1}),[{id:'first',status:'failed'},{id:'second',status:'completed'}]);
 assert.deepEqual(calls,['fail:first','complete:second']);
});

test('parallel execution respects concurrency and excludes unavailable leases',async()=>{
 const roles=Array.from({length:6},(_,i)=>({id:'role-'+i,mode:'observe-and-propose',intervalSeconds:3600}));
 let active=0,peak=0;
 const completed=[];
 const handlers=Object.fromEntries(roles.map(role=>[role.id,async()=>{
 active++;peak=Math.max(peak,active);
 await new Promise(resolve=>setTimeout(resolve,15));
 active--;return {ok:true};
 }]));
 const store={claimDue:async(id)=>id==='role-5'?null:{id},complete:async(lease)=>{completed.push(lease.id)},fail:async()=>{throw new Error('unexpected failure')}};
 const results=await runDueAgents({registry:{roles},store,handlers,concurrency:3});
 assert.equal(peak,3);
 assert.equal(results.length,5);
 assert.equal(new Set(completed).size,5);
 assert.ok(!completed.includes('role-5'));
 await assert.rejects(runDueAgents({registry:{roles},store,handlers,concurrency:6}),/Invalid worker concurrency/);
});
