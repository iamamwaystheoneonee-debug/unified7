export async function runDueAgents({registry,store,handlers,now=Date.now()}) {
  const results=[];
  for(const role of registry.roles){
    if(role.mode!=="observe-and-propose" || !Object.hasOwn(handlers,role.id)) continue;
    const lease=await store.claimDue(role.id,now,role.intervalSeconds);
    if(!lease) continue;
    try {
      const evidence=await handlers[role.id]({roleId:role.id,mode:role.mode});
      await store.complete(lease,evidence);
      results.push({id:role.id,status:"completed"});
    } catch(error) {
      await store.fail(lease);
      results.push({id:role.id,status:"failed"});
    }
  }
  return results;
}
