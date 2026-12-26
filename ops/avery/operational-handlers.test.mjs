import test from 'node:test';
import assert from 'node:assert/strict';
import {operationalHandlers} from './operational-handlers.mjs';
test('reports actual workflow outcomes',async()=>{
 const handlers=operationalHandlers({request:async()=>new Response(JSON.stringify({workflow_runs:[{id:1,name:'CI',status:'completed',conclusion:'failure'},{id:2,name:'Build',status:'in_progress',conclusion:null}]}))});
 assert.equal((await handlers.devops()).runs.length,2);
 const quality=await handlers['quality-assurance']();
 assert.equal(quality.failed,1);assert.equal(quality.completed,1);assert.equal(quality.successful,0);
});
test('denied observation fails rather than fabricating results',async()=>{
 const handlers=operationalHandlers({request:async()=>new Response('',{status:403})});
 await assert.rejects(handlers.devops(),/unavailable/);
});

test('issue handlers use fixed repository and scoped labels, excluding pull requests',async()=>{
 const labels=[];
 const handlers=operationalHandlers({request:async(url)=>{
 const parsed=new URL(url);
 assert.equal(parsed.hostname,'api.github.com');
 assert.equal(parsed.pathname,'/repos/iamamwaystheoneonee-debug/unified7/issues');
 labels.push(parsed.searchParams.get('labels'));
 return new Response(JSON.stringify([{number:12,updated_at:'2026-12-14T00:00:00Z'},{number:13,pull_request:{}}]));
 }});
 for(const role of ['security','privacy','customer-operations']){
 const result=await handlers[role]();
 assert.deepEqual(result.issues.map(i=>i.number),[12]);
 }
 assert.deepEqual(labels,['security','privacy','bug']);
});
test('malformed issue response fails closed',async()=>{
 const handlers=operationalHandlers({request:async()=>new Response('{}')});
 await assert.rejects(handlers.security(),/Invalid issue response/);
});

const healthyHub={service:'unified-ai-integration-hub',ok:true,credentialsConfigured:true,durableStorage:true,databaseReady:true,accountConnectionsReady:true};
test('observes the existing hub healthz endpoint and only returns sanitized readiness',async()=>{
 const h=operationalHandlers({request:async(url,options)=>{
  assert.equal(url,'https://unified-ai-integration-hub.onrender.com/healthz');
  assert.equal(options.redirect,'error');
  return new Response(JSON.stringify({...healthyHub,unexpected:'must not be retained'}));
 }});
 const observed=await h.infrastructure();
 assert.equal(observed.healthy,true);
 assert.equal(observed.accountConnectionsReady,true);
 assert.equal(Object.hasOwn(observed,'unexpected'),false);
});
test('HTTP 200 does not prove hub account connections are ready',async()=>{
 for(const flag of ['credentialsConfigured','durableStorage','databaseReady','accountConnectionsReady']){
  const h=operationalHandlers({request:async()=>new Response(JSON.stringify({...healthyHub,[flag]:false}))});
  assert.equal((await h.infrastructure()).healthy,false);
 }
 const h=operationalHandlers({request:async()=>new Response(JSON.stringify({...healthyHub,accountConnectionsReady:'true'}))});
 assert.equal((await h.infrastructure()).healthy,false);
});
test('wrong service and denied hub observations fail closed',async()=>{
 const wrong=operationalHandlers({request:async()=>new Response(JSON.stringify({...healthyHub,service:'other'}))});
 await assert.rejects(wrong.infrastructure(),/Invalid integration hub/);
 const denied=operationalHandlers({request:async()=>new Response('',{status:403})});
 await assert.rejects(denied.infrastructure(),/unavailable/);
});
