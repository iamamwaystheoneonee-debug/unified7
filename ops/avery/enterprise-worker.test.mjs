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
 assert.deepEqual(await runDueAgents({registry,store,handlers}),[{id:'allowed',status:'completed'}]);
 assert.deepEqual(calls,['claim:allowed',['complete','allowed',{observed:true}],'claim:busy']);
});
test('handler failure is recorded and later roles continue',async()=>{
 const registry={roles:['first','second'].map(id=>({id,mode:'observe-and-propose',intervalSeconds:3600}))};
 const calls=[];
 const store={claimDue:async(id)=>({id}),complete:async(l)=>calls.push('complete:'+l.id),fail:async(l)=>calls.push('fail:'+l.id)};
 const handlers={first:async()=>{throw new Error('failure');},second:async()=>({observed:true})};
 assert.deepEqual(await runDueAgents({registry,store,handlers}),[{id:'first',status:'failed'},{id:'second',status:'completed'}]);
 assert.deepEqual(calls,['fail:first','complete:second']);
});
