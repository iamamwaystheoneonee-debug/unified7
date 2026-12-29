import test from 'node:test'
import assert from 'node:assert/strict'
import {Wallet,ZeroAddress} from 'ethers'
import {amount,address,verify,assetLines,eligible,imported,readTarget,walletLines,ownerAuthorizedAccounts} from './send.mjs'

test('amounts are exact and bounded',()=>{
  assert.equal(amount('0.000001',6),1n)
  assert.equal(amount('9007199254740993.1',1),90071992547409931n)
  for(const s of ['-1','0','0.0000001','1e5','1.','+1','01','NaN']) assert.throws(()=>amount(s,6))
})
test('reject null, malformed and invalid checksum recipients',()=>{
  for(const a of [ZeroAddress,'vitalik.eth','0x1234','0xa0B86991c6218b36c1d19d4a2e9eb0ce3606eb48']) assert.throws(()=>address(a))
})
test('offline signature binds every approved field', async()=>{
  const w=Wallet.createRandom()
  const tx={to:w.address,nonce:0,chainId:1,type:2,value:0n,gasLimit:0n,maxFeePerGas:0n,maxPriorityFeePerGas:0n,data:'0x'}
  const raw=await w.signTransaction(tx)
  assert.doesNotThrow(()=>verify(raw,tx,w.address))
  assert.throws(()=>verify(raw,tx,ZeroAddress))
  for(const change of [{to:ZeroAddress},{chainId:43114},{data:'0x01'},{nonce:1},{value:1n},{maxFeePerGas:1n},{gasLimit:1n}])
    assert.throws(()=>verify(raw,{...tx,...change},w.address))
})

test('inventory separates sources, labels cached data and strips terminal controls',()=>{
  const rows=assetLines({cache:{},observations:[
    {symbol:'ETH',source:'INTERNAL_LEDGER',amount:'1',availableAmount:'1'},
    {symbol:'ETH\x1b[2J',source:'PROVIDER_API',amount:'1',availableAmount:'0.3'}
  ]})
  assert.match(rows[0],/cached/)
  assert.doesNotMatch(rows[2],/provider available/)
  assert.match(rows[3],/provider available 0.3/)
  assert.doesNotMatch(rows.join(''),/\x1b/)
})
test('inventory intersection excludes other networks and watch-only records without a signer',()=>{
  const a='0x1111111111111111111111111111111111111111'
  const b='0x2222222222222222222222222222222222222222'
  const row={source:'ONCHAIN_RPC',chainId:1,address:a}
  assert.deepEqual(eligible([a],[{...row,chainId:43114},{...row,address:b},{...row,source:'IMPORTED_REGISTRY'}]),[])
  assert.deepEqual(eligible([a,b],[row]),[a])
})
test('live signer accounts require an authenticated owner session and matching Ethereum inventory',()=>{
  const available=['0x0000000000000000000000000000000000000001']
  const observations=[{source:'ONCHAIN_RPC',chainId:1,address:available[0]}]
  assert.throws(()=>ownerAuthorizedAccounts(available,observations,false),/authenticated owner session/)
  assert.deepEqual(ownerAuthorizedAccounts(available,observations,true),available)
  assert.deepEqual(ownerAuthorizedAccounts(available,[],true),[])
})

test('large offline inventory preserves rows without granting signing rights',()=>{
  const records=Array.from({length:3800},(_,i)=>({symbol:'TOKEN'+i,source:'ONCHAIN_RPC',amount:'2.5',priceUsd:2}))
  const data=imported(records)
  const lines=assetLines(data)
  assert.equal(lines.at(-1),'Records: 3800')
  assert.match(lines.at(-2),/TOKEN3799.*approx USD 5.*spendable unknown/)
  assert.equal(data.observations[0].source,'LOCAL IMPORT')
  assert.equal(records[0].source,'ONCHAIN_RPC')
  assert.throws(()=>imported([{balance:1}]))
})
test('native USDC label requires the chain and contract',()=>{
  const r={chainId:1,symbol:'USDC',contractAddress:'0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'}
  const lines=assetLines({observations:[r,{...r,chainId:10},{...r,contractAddress:null}]})
  assert.equal(lines.filter(l=>l.includes('native USDC')).length,1)
})

test('local and hosted reads keep session and integration credentials separate',()=>{
  assert.deepEqual(readTarget('/api/v1/wallets',true),{url:'http://127.0.0.1:3000/api/v1/wallets',setting:'U7_LOCAL_INTEGRATION_KEY_FILE'})
  assert.equal(readTarget('/api/v1/wallets').setting,'U7_INTEGRATION_KEY_FILE')
  assert.equal(readTarget('/api/assets/unified',true).setting,'U7_LOCAL_SESSION_FILE')
  assert.equal(readTarget('/api/circle/balances').setting,'U7_SESSION_FILE')
  assert.throws(()=>readTarget('//example.com'))
})
test('wallet registry shows addresses without duplicating the ledger amount',()=>{
  const lines=walletLines({wallets:[{asset:'LINK',ledgerBalance:'123.456',addresses:{ethereum:'abc',bitcoin:'def',solana:'ghi'}}]})
  assert.equal(lines.filter(l=>l.includes('123.456')).length,1)
  assert.equal(lines.length,6)
  assert.throws(()=>walletLines({}))
})
