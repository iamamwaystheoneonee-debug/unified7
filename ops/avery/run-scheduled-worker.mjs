import pg from 'pg';
import {operationalHandlers} from './operational-handlers.mjs';
import {retryTransient} from './retry-transient.mjs';
import { readFile } from 'node:fs/promises';
import { runDueAgents } from './enterprise-worker.mjs';
import { createWorkerStore } from './postgres-worker-store.mjs';

const registry=JSON.parse(await readFile(new URL('./enterprise-agents.json',import.meta.url),'utf8'));
if(registry.defaultPolicy!=='deny'||registry.roles.length!==30||new Set(registry.roles.map(r=>r.id)).size!==30) throw new Error('Invalid registry');
const url=process.env.AVERY_WORKER_DATABASE_URL;
if(!url||url===process.env.DATABASE_URL) throw new Error('Separate worker database required');
const pool=new pg.Pool({connectionString:url,max:2,connectionTimeoutMillis:5000,statement_timeout:10000});
const handlers = {
  ...operationalHandlers(),
  infrastructure:async()=>{
    const response=await retryTransient(async()=>{const res=await fetch('https://unified-ai-integration-hub.onrender.com/',{signal:AbortSignal.timeout(15000),redirect:'error'});if([429,502,503,504].includes(res.status)){await res.body?.cancel();throw Object.assign(new Error('Temporary upstream failure'),{status:res.status});}return res;});
    return {kind:'http-observation',status:response.status,healthy:response.ok,observedAt:new Date().toISOString()};
  },
  recovery:async()=>{await retryTransient(()=>pool.query('SELECT 1'));return {kind:'worker-database-connectivity',observedAt:new Date().toISOString()};}
};
try {
  const store=await createWorkerStore(pool);
  const results=await runDueAgents({registry,store,handlers});
  console.log(JSON.stringify({event:'avery-scheduled-run',results,unimplemented:registry.roles.filter(r=>!Object.hasOwn(handlers,r.id)).map(r=>r.id)}));
  if(results.some(r=>r.status==='failed')) process.exitCode=1;
} finally {await pool.end();}
