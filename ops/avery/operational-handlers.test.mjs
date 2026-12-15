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
