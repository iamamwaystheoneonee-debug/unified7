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
