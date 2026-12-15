import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeAwareness} from './operational-awareness.mjs';
test('missing evidence stays unknown',()=>assert.ok(summarizeAwareness([],100).every(x=>x.status==='unknown')));
test('fresh evidence expires and future evidence is ignored',()=>{
 const o={domain:'runtime',source:'worker',observedAt:90,ttlMs:20,status:'healthy'};
 assert.equal(summarizeAwareness([o,{...o,observedAt:200}],100)[0].status,'healthy');
 assert.equal(summarizeAwareness([o],110)[0].status,'stale');
});
