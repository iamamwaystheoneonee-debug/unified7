import {retryTransient} from './retry-transient.mjs';
const repository='iamamwaystheoneonee-debug/unified7';
export function operationalHandlers({request=fetch}={}){
 async function workflows(){
  return retryTransient(async()=>{
   const response=await request('https://api.github.com/repos/'+repository+'/actions/runs?branch=main&per_page=30',{headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!response.ok){await response.body?.cancel();throw Object.assign(new Error('Workflow observation unavailable'),{status:response.status});}
   const data=await response.json();
   if(!Array.isArray(data.workflow_runs))throw new Error('Invalid workflow response');
   return data.workflow_runs;
  });
 }
 return {
  devops:async()=>{const runs=await workflows();return {kind:'workflow-observation',observedAt:new Date().toISOString(),runs:runs.map(r=>({id:r.id,name:r.name,status:r.status,conclusion:r.conclusion}))};},
  'quality-assurance':async()=>{const runs=await workflows();const completed=runs.filter(r=>r.status==='completed');return {kind:'ci-quality-observation',observedAt:new Date().toISOString(),sampleSize:runs.length,completed:completed.length,failed:completed.filter(r=>r.conclusion==='failure').length,successful:completed.filter(r=>r.conclusion==='success').length};}
 };
}
