import test from 'node:test';
import assert from 'node:assert/strict';
import { observeLiquidityRail, unavailableLiquidityRail, createLiquidityMonitor } from '../src/lib/liquidity-monitor.ts';

const owner = {id:'owner-private',email:'private@example.invalid'};
const reader = read => ({rail:'Coinbase Advanced Trade',matchesOwner:user=>user.id===owner.id,read});
test('live status requires a uniquely bound user and a successful actual adapter return',async()=>{
  let calls=0;
  const read=async user=>{calls++; assert.equal(user,owner); return {status:'LIVE_PROVIDER_RESPONSE',balances:[{amount:'PRIVATE_AMOUNT'}],token:'SECRET'};};
  assert.equal((await observeLiquidityRail([],reader(read))).status,'OWNER_BINDING_REQUIRED');
  assert.equal((await observeLiquidityRail([owner,{...owner}],reader(read))).status,'OWNER_BINDING_AMBIGUOUS');
  assert.equal(calls,0);
  const times=[100,142];
  const observed=await observeLiquidityRail([owner],reader(read),()=>times.shift());
  assert.equal(calls,1);
  assert.equal(observed.status,'LIVE_PROVIDER_RESPONSE');
  assert.equal(observed.adapterElapsedMs,42);
  assert.doesNotMatch(JSON.stringify(observed),/PRIVATE_AMOUNT|SECRET|owner-private|private@example/);
});
test('missing credentials, denied permissions and unverified adapter return truthful states',async()=>{
  for(const status of ['NOT_CONFIGURED','COINBASE_KEY_NOT_READ_ONLY','COINBASE_ACCOUNT_READ_FAILED']) {
    assert.equal((await observeLiquidityRail([owner],reader(async()=>({status})))).status,status);
  }
  assert.equal((await observeLiquidityRail([owner],reader(async()=>({status:'COINBASE_PRIVATE_SECRET'})))).status,'PROVIDER_ERROR');
  assert.equal((await observeLiquidityRail([owner],reader(async()=>{throw new Error('SECRET')}))).status,'PROVIDER_ERROR');
  const missing=unavailableLiquidityRail('Swiss Clearing Exchange');
  assert.equal(missing.status,'ADAPTER_NOT_CONFIGURED');
  assert.equal(missing.adapterElapsedMs,null);
});
test('overlapping monitor cycles do not duplicate requests and errors release the guard',async()=>{
  let calls=0, errors=0, finish;
  const run=createLiquidityMonitor(async()=>{calls++; if(calls===1) await new Promise(resolve=>{finish=resolve}); else throw Error('unavailable');},()=>errors++);
  const first=run();
  await run();
  assert.equal(calls,1);
  finish();
  await first;
  await run();
  await run();
  assert.equal(calls,3);
  assert.equal(errors,2);
});
