import pg from 'pg';
import {operationalHandlers} from './operational-handlers.mjs';
import {retryTransient} from './retry-transient.mjs';
import { readFile } from 'node:fs/promises';
import { runDueAgents, waitForWorkerDelay } from './enterprise-worker.mjs';
import { createWorkerStore } from './postgres-worker-store.mjs';

const registry = JSON.parse(await readFile(new URL('./enterprise-agents.json', import.meta.url),'utf8'));
if (registry.defaultPolicy !== 'deny' || registry.roles.length !== 30 || new Set(registry.roles.map(r=>r.id)).size !== 30) throw new Error('Invalid role registry');
if (!process.env.AVERY_WORKER_DATABASE_URL || process.env.AVERY_WORKER_DATABASE_URL === process.env.DATABASE_URL) throw new Error('Dedicated worker database required');
const pool = new pg.Pool({connectionString:process.env.AVERY_WORKER_DATABASE_URL, max:3, connectionTimeoutMillis:5000, statement_timeout:10000});
const shutdown=new AbortController();
process.on('SIGTERM',()=>shutdown.abort());
process.on('SIGINT',()=>shutdown.abort());
const handlers = {
  ...operationalHandlers(),
  infrastructure: async()=> {
    const response=await retryTransient(async()=>{const res=await fetch('https://unified-ai-integration-hub.onrender.com/',{signal:AbortSignal.timeout(15000),redirect:'error'});if([429,502,503,504].includes(res.status)){await res.body?.cancel();throw Object.assign(new Error('Temporary upstream failure'),{status:res.status});}return res;});
    return {kind:'http-observation',status:response.status,healthy:response.ok,observedAt:new Date().toISOString()};
  },
  recovery: async()=> {
    await retryTransient(()=>pool.query('SELECT 1'));
    return {kind:'worker-database-connectivity',observedAt:new Date().toISOString()};
  }
};
try {
  const store=await createWorkerStore(pool);
  console.log(JSON.stringify({event:'avery-worker-start',configured:registry.roles.length,implemented:Object.keys(handlers)}));
  while(!shutdown.signal.aborted){
    const results=await runDueAgents({registry,store,handlers,signal:shutdown.signal});
    console.log(JSON.stringify({event:'avery-worker-heartbeat',results,unimplemented:registry.roles.filter(r=>!Object.hasOwn(handlers,r.id)).map(r=>r.id)}));
    if(!shutdown.signal.aborted) await waitForWorkerDelay(30000,shutdown.signal);
  }
} finally {await pool.end();}
