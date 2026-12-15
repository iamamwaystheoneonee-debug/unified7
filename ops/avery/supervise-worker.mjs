import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
if(!process.env.AVERY_WORKER_DATABASE_URL)throw new Error('Dedicated worker database configuration required');
let stopping=false,child;
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopping=true;child?.kill('SIGTERM');});
let failures=0;
while(!stopping){
 const started=Date.now();
 const outcome=await new Promise(resolve=>{
 child=spawn(process.execPath,[fileURLToPath(new URL('./run-enterprise-worker.mjs',import.meta.url))],{stdio:'inherit',env:process.env});
 child.once('error',()=>resolve('spawn-error'));
 child.once('exit',(code,signal)=>resolve(code??signal));
 });
 child=undefined;
 if(stopping)break;
 if(Date.now()-started>300000)failures=0;
 failures++;
 const delay=Math.min(300000,1000*2**Math.min(failures,8));
 console.error(JSON.stringify({event:'avery-worker-restart',outcome,delay}));
 await sleep(delay);
}
