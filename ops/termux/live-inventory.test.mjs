import test from 'node:test'
import assert from 'node:assert/strict'
import {liveInventory} from './live-inventory.mjs'

test('non-interactive monitor refuses before accessing inventory',async()=>{
  let reads=0
  await assert.rejects(liveInventory({terminal:false,read:()=>{reads++}}),/private interactive terminal/)
  assert.equal(reads,0)
})
test('reads are serial; authentication failure stops without emitting previous data',async()=>{
  const events=[]
  let readCount=0
  await assert.rejects(liveInventory({
    terminal:true, now:()=> 'fixed',
    read:async()=>{events.push('read'); if(++readCount===2) throw new Error('expired'); return {success:true,observations:[]}},
    format:data=>{assert.equal(data.success,true);return ['formatted private inventory']},
    write:value=>{events.push('write');assert.match(value,/fixed.*\nformatted private inventory/)},
    wait:async ms=>{assert.equal(ms,300000);events.push('wait')}
  }),/expired/)
  assert.deepEqual(events,['read','write','wait','read'])
})
test('invalid inventory never prints or schedules further access',async()=>{
  await assert.rejects(liveInventory({terminal:true,read:async()=>({success:false,observations:[]}),
    write:()=>assert.fail('must not write'),wait:()=>assert.fail('must not wait')}),/unavailable/)
})
