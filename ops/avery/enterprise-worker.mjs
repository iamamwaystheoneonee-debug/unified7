export async function runDueAgents({registry,store,handlers,now=Date.now(),concurrency=3}) {
 if(!Number.isInteger(concurrency)||concurrency<1||concurrency>5)throw new Error('Invalid worker concurrency');
 const roles=registry.roles.filter(role=>role.mode==='observe-and-propose'&&Object.hasOwn(handlers,role.id));
 const results=new Array(roles.length);
 let cursor=0;
 async function worker(){
  while(cursor<roles.length){
   const index=cursor++;
   const role=roles[index];
   const lease=await store.claimDue(role.id,now,role.intervalSeconds);
   if(!lease)continue;
   try{
    const evidence=await handlers[role.id]({roleId:role.id,mode:role.mode});
    await store.complete(lease,evidence);
    results[index]={id:role.id,status:'completed'};
   }catch(error){
    await store.fail(lease);
    results[index]={id:role.id,status:'failed'};
   }
  }
 }
 const outcomes=await Promise.allSettled(Array.from({length:Math.min(concurrency,roles.length)},worker));
 const failure=outcomes.find(outcome=>outcome.status==='rejected');
 if(failure)throw failure.reason;
 return results.filter(Boolean);
}
