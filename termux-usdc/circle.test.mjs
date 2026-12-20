import test from 'node:test'
import assert from 'node:assert/strict'
import {circleBalances} from './circle.mjs'

test('production aliases use only the fixed Circle GET endpoint',async t=>{
  const key = crypto.randomUUID()
  const id = crypto.randomUUID()
  const request = t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://api.circle.com/v1/w3s/wallets/'+id+'/balances?includeAll=true')
    assert.equal(options.method,'GET')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.Authorization,'Bearer '+key)
    return Response.json({data:{tokenBalances:[]}})
  })
  const fields = {CIRCLE_PRODUCTION_API_KEY:key,CIRCLE_PRODUCTION_WALLET_ID:id}
  assert.deepEqual(await circleBalances({customFields:fields}),[])
  await assert.rejects(circleBalances({customFields:{...fields,circleWalletId:crypto.randomUUID()}}))
  await assert.rejects(circleBalances({customFields:{circleApiKey:key}}))
  assert.equal(request.mock.callCount(),1)
})

test('encrypted UNIFIED7 session rejects non-live responses',async t=>{
  const secrets = {customFields:{u7SessionToken:crypto.randomUUID()}}
  let status = 'UNVERIFIED'
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://sovereigns.ca/api/circle/balances')
    assert.equal(options.method,'GET')
    assert.equal(options.redirect,'error')
    return Response.json({success:true,status,balances:[]})
  })
  await assert.rejects(circleBalances(secrets))
  status = 'LIVE_PROVIDER_RESPONSE'
  assert.deepEqual(await circleBalances(secrets),[])
})
