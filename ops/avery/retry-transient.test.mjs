import test from 'node:test';
import assert from 'node:assert/strict';
import {retryTransient} from './retry-transient.mjs';
test('recovers transient failures with bounded backoff',async()=>{
 let n=0;const delays=[];
 assert.equal(await retryTransient(async()=>{if(++n<3)throw Object.assign(new Error('temporary'),{status:503});return 'ok';},{wait:async ms=>delays.push(ms)}),'ok');
 assert.deepEqual(delays,[1000,2000]);
});
test('permanent failure is never retried',async()=>{
 let n=0;await assert.rejects(retryTransient(async()=>{n++;throw Object.assign(new Error('denied'),{status:403});},{wait:async()=>{}}),/denied/);assert.equal(n,1);
});
test('exhaustion propagates failure',async()=>{
 let n=0;await assert.rejects(retryTransient(async()=>{n++;throw Object.assign(new Error('outage'),{status:503});},{wait:async()=>{}}),/outage/);assert.equal(n,3);
});
