import test from 'node:test'
import assert from 'node:assert/strict'
import {reserveAttempt,seal,unlock,deviceSecret} from './security.mjs'

test('missing device, malformed device reference and non-string PIN fail closed',async()=>{
  const pin = String(crypto.getRandomValues(new Uint32Array(1))[0]).padStart(10,'0')
  const device = crypto.randomUUID()
  await assert.rejects(seal(pin,{},'test',undefined),/Invalid device/)
  await assert.rejects(seal(Number(pin),{},'test',device),/PIN length/)
  assert.throws(()=>deviceSecret({alias:'invalid',challenge:'invalid'}),/Invalid binding/)
  const box = await seal(pin,{},'test',device)
  assert.deepEqual(await unlock(pin,box,'test',device),{})
  await assert.rejects(unlock(pin,{...box,salt:null},'test',device),/Invalid device/)
})

test('malformed cooldown records cannot silently reset attempts',()=>{
  for (const state of [{count:5,until:0},{count:2,until:-1},{count:0,until:1}])
    assert.throws(()=>reserveAttempt(state,1000),/Locked/)
  assert.throws(()=>reserveAttempt({count:0,until:0},NaN),/Locked/)
})
