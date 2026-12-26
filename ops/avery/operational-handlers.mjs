import {retryTransient} from './retry-transient.mjs';
const repository='iamamwaystheoneonee-debug/unified7';
export function operationalHandlers({request=fetch}={}){
 async function hubReadiness(){
  return retryTransient(async()=>{
   const response=await request('https://unified-ai-integration-hub.onrender.com/healthz',{signal:AbortSignal.timeout(15000),redirect:'error'});
   if(!response.ok){await response.body?.cancel();throw Object.assign(new Error('Integration hub observation unavailable'),{status:response.status});}
   const data=await response.json();
   if(data?.service!=='unified-ai-integration-hub'||data.ok!==true)throw new Error('Invalid integration hub health response');
   const flags=Object.fromEntries(['credentialsConfigured','durableStorage','databaseReady','accountConnectionsReady'].map(key=>[key,data[key]===true]));
   return {kind:'http-observation',service:data.service,status:response.status,healthy:Object.values(flags).every(Boolean),...flags,observedAt:new Date().toISOString()};
  });
 }
 async function workflows(){
  return retryTransient(async()=>{
   const response=await request('https://api.github.com/repos/'+repository+'/actions/runs?branch=main&per_page=30',{headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!response.ok){await response.body?.cancel();throw Object.assign(new Error('Workflow observation unavailable'),{status:response.status});}
   const data=await response.json();
   if(!Array.isArray(data.workflow_runs))throw new Error('Invalid workflow response');
   return data.workflow_runs;
  });
 }
 async function issues(label){
  const response=await retryTransient(async()=>{
   const res=await request('https://api.github.com/repos/'+repository+'/issues?state=open&per_page=30&labels='+encodeURIComponent(label),{headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!res.ok){await res.body?.cancel();throw Object.assign(new Error('Issue observation unavailable'),{status:res.status});}
   return res.json();
  });
  if(!Array.isArray(response))throw new Error('Invalid issue response');
  return {kind:'labeled-issue-observation',label,observedAt:new Date().toISOString(),sampleLimit:30,issues:response.filter(i=>!i.pull_request).map(i=>({number:i.number,updatedAt:i.updated_at}))};
 }
 return {
  infrastructure:hubReadiness,
  security:()=>issues('security'),
  privacy:()=>issues('privacy'),
  'customer-operations':()=>issues('bug'),
  devops:async()=>{const runs=await workflows();return {kind:'workflow-observation',observedAt:new Date().toISOString(),runs:runs.map(r=>({id:r.id,name:r.name,status:r.status,conclusion:r.conclusion}))};},
  'quality-assurance':async()=>{const runs=await workflows();const completed=runs.filter(r=>r.status==='completed');return {kind:'ci-quality-observation',observedAt:new Date().toISOString(),sampleSize:runs.length,completed:completed.length,failed:completed.filter(r=>r.conclusion==='failure').length,successful:completed.filter(r=>r.conclusion==='success').length};}
 };
}
